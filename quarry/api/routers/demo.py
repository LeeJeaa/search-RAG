"""Development-only parser preview and public-scope retrieval demo.

Parsing never indexes or persists its upload. Retrieval reads the existing public
travel-guide index and uses the project's actual embedding and search pipeline.
Offsets are Unicode code-point indices into source_text, with an exclusive end.
"""
from __future__ import annotations

import asyncio
import hashlib
import io
import logging
import time
import zipfile
import zlib
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field, ValidationError
from starlette.concurrency import run_in_threadpool

from quarry.common.ids import make_chunk_id
from quarry.infra.settings import Settings, get_settings
from quarry.ingest.parsers.markdown import MarkdownParser
from quarry.ingest.splitter import DEFAULT_POLICY, split

log = logging.getLogger(__name__)

MAX_FILE_BYTES = 2 * 1024 * 1024
MAX_DOCX_EXPANDED_BYTES = 16 * 1024 * 1024
MAX_DOCX_MEMBER_BYTES = 8 * 1024 * 1024
MAX_DOCX_MEMBERS = 1024
MAX_DOCX_COMPRESSION_RATIO = 200
SUPPORTED = {".md", ".markdown", ".txt", ".docx"}


def require_demo(settings: Annotated[Settings, Depends(get_settings)]) -> None:
    """The dependency remains effective when this router is included in the main app."""
    if settings.app_env != "development":
        raise HTTPException(403, "Demo 接口仅在 development 环境开放")


router = APIRouter(
    prefix="/demo/api", tags=["demo"], dependencies=[Depends(require_demo)],
)


class DemoSearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=500)
    top_k: int = Field(default=5, ge=1, le=10)


def _filename(value: str | None) -> str:
    # Browsers may send Windows fakepath, including when the host runs on Linux.
    name = (value or "").replace("\\", "/").rsplit("/", 1)[-1]
    if (not name or len(name) > 200 or any(ord(c) < 32 for c in name)
            or Path(name).suffix.lower() not in SUPPORTED):
        raise HTTPException(400, "文件名或格式不支持；仅支持 md、markdown、txt、docx")
    return name


def _validate_docx(data: bytes) -> None:
    """Bound actual decompression as well as ZIP directory sizes before python-docx."""
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            members = archive.infolist()
            names = {member.filename for member in members}
            if not {"[Content_Types].xml", "word/document.xml"}.issubset(names):
                raise HTTPException(400, "DOCX 格式错误：缺少必要的 Word 文档内容")
            if len(members) > MAX_DOCX_MEMBERS:
                raise HTTPException(400, "DOCX ZIP 条目过多，超过安全限制")
            if len(names) != len(members):
                raise HTTPException(400, "DOCX ZIP 包含重复条目")
            if sum(m.file_size for m in members) > MAX_DOCX_EXPANDED_BYTES:
                raise HTTPException(400, "DOCX ZIP 解压大小超过 16 MiB 安全限制")
            total = 0
            for member in members:
                if (member.flag_bits & 1 or member.file_size > MAX_DOCX_MEMBER_BYTES
                        or member.file_size > max(member.compress_size, 1)
                        * MAX_DOCX_COMPRESSION_RATIO):
                    raise HTTPException(400, "DOCX ZIP 加密、条目大小或压缩比超过安全限制")
                member_total = 0
                xml = member.filename.lower().endswith((".xml", ".rels"))
                previous = b""
                with archive.open(member) as stream:
                    while block := stream.read(64 * 1024):
                        total += len(block)
                        member_total += len(block)
                        if (total > MAX_DOCX_EXPANDED_BYTES
                                or member_total > MAX_DOCX_MEMBER_BYTES):
                            raise HTTPException(400, "DOCX ZIP 实际解压大小超过安全限制")
                        if xml and (b"<!DOCTYPE" in previous + block
                                    or b"<!ENTITY" in previous + block):
                            raise HTTPException(400, "DOCX XML 不允许 DTD 或实体声明")
                        previous = block[-16:]
    except HTTPException:
        raise
    except (zipfile.BadZipFile, zipfile.LargeZipFile, RuntimeError,
            NotImplementedError, OSError, EOFError, ValueError, zlib.error) as exc:
        raise HTTPException(400, "DOCX 格式错误：无效或损坏的 ZIP 文档") from exc


def _kind(content: str) -> str:
    """Label the atomic children emitted by the existing splitter."""
    if content.lstrip().startswith("```"):
        return "code"
    lines = [line.strip() for line in content.splitlines() if line.strip()]
    if lines and all(line.startswith("|") and line.endswith("|") for line in lines):
        return "table"
    return "text"


def _preview(data: bytes, filename: str, collection: str, max_child_size: int) -> dict:
    started = time.perf_counter()
    suffix = Path(filename).suffix.lower()
    warnings: list[str] = []
    source_kind = "original"
    with TemporaryDirectory(prefix="quarry-demo-") as directory:
        # A fixed local name prevents uploaded names from becoming disk paths.
        path = Path(directory) / f"upload{suffix}"
        path.write_bytes(data)
        if suffix == ".docx":
            _validate_docx(data)
            try:
                from docx import Document

                from quarry.ingest.parsers.docx import DocxParser
            except ImportError as exc:
                raise HTTPException(503, "DOCX 解析依赖未安装；请安装项目 parse extra") from exc
            try:
                # Malformed packages can retain python-docx's ZIP reader in an
                # exception traceback. A memory stream avoids Windows file locks.
                document = Document(io.BytesIO(data))
                source_text = "\n".join(
                    text for p in document.paragraphs if (text := p.text.strip())
                )
                parser = DocxParser()
                sections = parser.parse(path)
            except Exception as exc:
                # Malformed OPC/XML packages raise several library-specific exceptions.
                # Never return the exception text, local paths, or uploaded XML.
                raise HTTPException(400, "DOCX 格式错误：无法解析 Word 文档结构") from exc
            source_kind = "canonical"
            warnings.append(
                "DOCX 的 source_text 是 canonical 文本：非空普通段落去除首尾空白后"
                "以换行拼接（含标题）。所有位置均指向该文本，并非 Word 文件字节或页码；"
                "现有解析器不抽取原生 Word 表格、页眉页脚、图片或文本框，且忽略首个标题前的正文。"
            )
        else:
            try:
                original = data.decode("utf-8")
            except UnicodeDecodeError as exc:
                raise HTTPException(400, "文本必须使用 UTF-8 编码") from exc
            if "\x00" in original:
                raise HTTPException(400, "文本格式错误：包含 NUL 字符，请上传 UTF-8 纯文本")
            # Path.read_text uses universal newline conversion, just like MarkdownParser.
            source_text = path.read_text(encoding="utf-8")
            if source_text != original:
                source_kind = "canonical"
                warnings.append("文本换行已按现有解析器规则统一为 LF；位置指向返回的 source_text。")
            parser = MarkdownParser()
            sections = parser.parse(path)

    if not source_text.strip():
        raise HTTPException(400, "文件没有可解析的文本内容")
    if not sections:
        detail = "未解析到正文内容（仅标题或空白不产生小节）"
        if suffix == ".docx":
            detail += "；现有 DOCX 解析器要求 Heading 标题样式及其后的正文，且不抽取原生表格"
        raise HTTPException(400, detail)

    policy = {**DEFAULT_POLICY, "atomic_kinds": list(DEFAULT_POLICY["atomic_kinds"]),
              "max_child_size": max_child_size}
    source_uri = f"{collection}/{filename}"
    result_sections = []
    kinds = {"text": 0, "table": 0, "code": 0}
    chunks = verified_chunks = 0
    for index, section in enumerate(sections):
        parent, children = split(section, policy=policy)
        parent_id = make_chunk_id(collection, source_uri, parent.heading_path, parent.content)
        result_children = []
        for child in children:
            kind = _kind(child.content)
            verified = (
                0 <= parent.char_start <= child.char_start < child.char_end
                <= parent.char_end <= len(source_text)
                and source_text[child.char_start:child.char_end] == child.content
                and source_text[parent.char_start:parent.char_end] == parent.content
            )
            result_children.append({
                "chunk_id": make_chunk_id(
                    collection, source_uri, [*child.heading_path, f"#{child.ord}"], child.content,
                ),
                "content": child.content, "char_start": child.char_start,
                "char_end": child.char_end, "ord": child.ord, "kind": kind,
                "verified": verified,
            })
            kinds[kind] += 1
            chunks += 1
            verified_chunks += int(verified)
        result_sections.append({
            "index": index, "heading_path": parent.heading_path, "content": parent.content,
            "char_start": parent.char_start, "char_end": parent.char_end,
            "parent_id": parent_id, "children": result_children,
        })
    if verified_chunks != chunks:
        warnings.append("部分块未通过 source_text 区间校验；请检查现有解析器输出。")
    if any(len(c["content"]) > policy["hard_max"]
           for s in result_sections for c in s["children"]):
        warnings.append("现有 splitter 保留表格和代码原子块，原子块可能超过 hard_max。")
    return {
        "filename": filename, "format": suffix[1:], "parser_tier": parser.tier,
        "collection": collection, "source_uri": source_uri, "source_text": source_text,
        "source_kind": source_kind, "document_sha256": hashlib.sha256(data).hexdigest(),
        "elapsed_ms": round((time.perf_counter() - started) * 1000, 3),
        "policy": policy, "sections": result_sections,
        "stats": {"sections": len(sections), "parents": len(sections), "chunks": chunks,
                  "characters": len(source_text), "tables": kinds["table"],
                  "code_blocks": kinds["code"], "verified_chunks": verified_chunks},
        "warnings": warnings,
    }


@router.post("/parse")
async def parse(
    file: Annotated[UploadFile, File(description="md / markdown / txt / docx，最多 2 MiB")],
    collection: Annotated[str, Form(
        min_length=1, max_length=100, pattern=r"^[a-zA-Z0-9][a-zA-Z0-9_-]*$",
    )] = "travel-guide",
    max_child_size: Annotated[int, Form(ge=120, le=800)] = 400,
) -> dict:
    """Preview real parser/splitter output. Nothing is indexed or retained.

    document_sha256 hashes the original upload bytes. All char intervals are
    half-open Unicode code-point offsets into the returned source_text.
    max_child_size is a packing target; hard_max limits non-atomic text only.
    """
    filename = _filename(file.filename)
    try:
        data = await file.read(MAX_FILE_BYTES + 1)
    finally:
        await file.close()
    if len(data) > MAX_FILE_BYTES:
        raise HTTPException(413, "文件大小超过 2 MiB 上限")
    if not data:
        raise HTTPException(400, "上传文件为空")
    return await run_in_threadpool(_preview, data, filename, collection, max_child_size)


@router.post("/search")
async def search_demo(payload: DemoSearchRequest) -> dict:
    """Query only public travel-guide data through the production search pipeline."""
    query = payload.query.strip()
    if not query:
        raise HTTPException(400, "请输入检索问题")
    try:
        settings = get_settings()
    except ValidationError as exc:
        raise HTTPException(503, "真实检索未配置；请检查服务端 .env 设置") from exc

    try:
        from quarry.api.models import to_payload
        from quarry.infra.db import init_pool
        from quarry.pipeline import search_evidence

        async with asyncio.timeout(max(30.0, min(settings.api_request_timeout_s, 60.0))):
            await init_pool()
            result = await search_evidence(
                "travel-guide", query, caller_labels=["public"], top_k=payload.top_k,
                use_rerank=True, use_facts=True,
            )
    except TimeoutError as exc:
        raise HTTPException(504, "检索超时，请稍后重试") from exc
    except ValueError as exc:
        raise HTTPException(404, "公开旅行语料集合不可用") from exc
    except Exception as exc:
        log.exception("本地检索 Demo 执行失败")
        raise HTTPException(
            503, "检索后端暂不可用；请检查 PostgreSQL、模型配置及集合索引",
        ) from exc
    return to_payload(result, str(uuid4()))
