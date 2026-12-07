"""Real parser/splitter API tests; no DB, Redis, external services, or models."""
from __future__ import annotations

import hashlib
import io
import os
import subprocess
import sys
import zipfile
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from quarry.api import demo
from quarry.api.routers import demo as routes
from quarry.common.ids import make_chunk_id
from quarry.infra.settings import get_settings
from quarry.ingest.parsers.markdown import MarkdownParser
from quarry.ingest.splitter import split


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("APP_ENV", "development")
    with TestClient(demo.app) as value:
        yield value


@pytest.fixture
def backend_config(monkeypatch):
    """Backend imports initialize logging; supply test values without a local .env."""
    values = {
        "POSTGRES_PASSWORD": "test-only-password",
        "LLM_BASE_URL": "https://models.example.invalid/v1",
        "LLM_API_KEY": "test-only-key",
        "MODEL_EMBED": "test-embedding",
        "EMBED_BACKEND": "fake",
        "RERANK_BACKEND": "noop",
        "APP_ENV": "development",
    }
    for name, value in values.items():
        monkeypatch.setenv(name, value)
    get_settings.cache_clear()
    try:
        yield
    finally:
        get_settings.cache_clear()


def upload(client, content, filename="guide.md", **form):
    if isinstance(content, str):
        content = content.encode("utf-8")
    return client.post("/demo/api/parse", files={"file": (filename, content)}, data=form)


def assert_verified(body):
    source = body["source_text"]
    count = 0
    for section in body["sections"]:
        start, end = section["char_start"], section["char_end"]
        assert source[start:end] == section["content"]
        for order, child in enumerate(section["children"]):
            assert child["ord"] == order
            assert start <= child["char_start"] < child["char_end"] <= end
            assert source[child["char_start"]:child["char_end"]] == child["content"]
            assert child["verified"] is True
            count += 1
    assert count == body["stats"]["chunks"] == body["stats"]["verified_chunks"]


def test_markdown_contract_matches_real_parser_splitter_and_indexer_ids(client, tmp_path):
    source = (
        "# 西安指南\n\n## 游览😀\n\n第一段介绍。\n\n"
        "| 景点 | 票价 |\n| --- | --- |\n| 城墙 | 54 |\n\n"
        "```python\nprint('西安')\n```\n\n最后一段。\n\n## 交通\n\n乘坐地铁。\n"
    )
    response = upload(client, source)
    assert response.status_code == 200, response.text
    body = response.json()
    assert set(body) == {
        "filename", "format", "parser_tier", "collection", "source_uri", "source_text",
        "source_kind", "document_sha256", "elapsed_ms", "policy", "sections", "stats", "warnings",
    }
    assert body["source_text"] == source
    assert body["source_kind"] == "original"
    assert body["source_uri"] == "travel-guide/guide.md"
    assert body["parser_tier"] == "A"
    assert body["format"] == "md"
    assert body["document_sha256"] == hashlib.sha256(source.encode()).hexdigest()
    assert body["elapsed_ms"] >= 0
    assert body["policy"] == {"max_child_size": 400, "hard_max": 800,
                              "atomic_kinds": ["table", "code"], "version": "v1"}
    assert body["stats"]["characters"] == len(source)
    assert body["stats"]["sections"] == body["stats"]["parents"] == 2
    assert body["stats"]["tables"] == body["stats"]["code_blocks"] == 1
    assert body["warnings"] == []
    assert_verified(body)

    path = tmp_path / "reference.md"
    path.write_bytes(source.encode())
    expected = MarkdownParser().parse(path)
    for index, (section, actual) in enumerate(zip(expected, body["sections"], strict=True)):
        parent, children = split(section, body["policy"])
        assert actual["index"] == index
        assert actual["heading_path"] == section.heading_path
        assert actual["parent_id"] == make_chunk_id(
            "travel-guide", "travel-guide/guide.md", parent.heading_path, parent.content,
        )
        for child, actual_child in zip(children, actual["children"], strict=True):
            assert actual_child["content"] == child.content
            # This is precisely index_document's child ID formula, including ord.
            assert actual_child["chunk_id"] == make_chunk_id(
                "travel-guide", "travel-guide/guide.md",
                [*child.heading_path, f"#{child.ord}"], child.content,
            )
    assert {c["kind"] for s in body["sections"] for c in s["children"]} == {
        "text", "table", "code",
    }


@pytest.mark.parametrize("filename", ["sample.md", "sample.markdown", "sample.txt", "sample.MD"])
def test_supported_utf8_formats_and_default_forms(client, filename):
    body = upload(client, "你好😀，内容。", filename).json()
    assert body["filename"] == filename
    assert body["format"] == Path(filename).suffix.lower()[1:]
    assert body["collection"] == "travel-guide"
    assert_verified(body)


def test_identical_siblings_have_distinct_ord_ids_and_collection_changes_ids(client):
    source = "x" * 1600
    first = upload(client, source, max_child_size="120").json()
    second = upload(client, source, max_child_size="120").json()
    children = first["sections"][0]["children"]
    assert len(children) == 2
    assert children[0]["content"] == children[1]["content"]
    assert children[0]["chunk_id"] != children[1]["chunk_id"]
    assert first["sections"] == second["sections"]
    other = upload(client, source, collection="private-guide", max_child_size="800").json()
    assert other["source_uri"] == "private-guide/guide.md"
    assert other["sections"][0]["parent_id"] != first["sections"][0]["parent_id"]
    assert other["sections"][0]["children"][0]["chunk_id"] != children[0]["chunk_id"]
    assert first["policy"]["max_child_size"] == 120
    assert other["policy"]["max_child_size"] == 800
    assert_verified(first)


def test_size_target_changes_packing_but_preserves_atomic_blocks(client):
    source = "甲" * 90 + "\n\n" + "乙" * 90 + "\n\n```\n" + "x" * 900 + "\n```"
    small = upload(client, source, max_child_size="120").json()
    large = upload(client, source, max_child_size="400").json()
    assert small["stats"]["chunks"] == 3
    assert large["stats"]["chunks"] == 2
    code = small["sections"][0]["children"][-1]
    assert code["kind"] == "code" and len(code["content"]) > 800
    assert any("hard_max" in warning for warning in small["warnings"])
    assert_verified(small)


def test_crlf_is_explicit_canonical_and_hash_is_original_upload(client):
    raw = "# 文档\r\n\r\n正文😀\r\n".encode()
    body = upload(client, raw).json()
    assert body["source_text"] == raw.decode().replace("\r\n", "\n")
    assert body["source_kind"] == "canonical"
    assert body["document_sha256"] == hashlib.sha256(raw).hexdigest()
    assert any("LF" in warning for warning in body["warnings"])
    assert_verified(body)


@pytest.mark.parametrize(("content", "filename", "message"), [
    (b"", "empty.md", "为空"),
    (b" \t\r\n", "blank.txt", "没有可解析"),
    (b"# Heading\n\n## Subheading\n", "headings.md", "未解析到正文"),
    (b"\xff\xfe", "encoded.txt", "UTF-8"),
    (b"binary\x00text", "binary.txt", "NUL"),
    (b"%PDF", "sample.pdf", "仅支持"),
    (b"zip?", "broken.docx", "DOCX 格式错误"),
])
def test_bad_uploads_have_clear_client_errors(client, content, filename, message):
    response = upload(client, content, filename)
    assert response.status_code == 400
    assert message in response.json()["detail"]


def test_file_size_boundary(client):
    # Exactly 2 MiB is admitted; this whitespace-only file reaches content validation.
    exact = upload(client, b" " * routes.MAX_FILE_BYTES, "big.txt")
    assert exact.status_code == 400 and "没有可解析" in exact.json()["detail"]
    oversized = upload(client, b"x" * (routes.MAX_FILE_BYTES + 1), "big.txt")
    assert oversized.status_code == 413 and "2 MiB" in oversized.json()["detail"]


@pytest.mark.parametrize("form", [
    {"max_child_size": "119"}, {"max_child_size": "801"}, {"max_child_size": "abc"},
    {"collection": "../escape"}, {"collection": " "}, {"collection": "a" * 101},
])
def test_form_validation(client, form):
    assert upload(client, "正文", **form).status_code == 422


def test_missing_multipart_file_is_validation_error(client):
    assert client.post("/demo/api/parse", data={"collection": "travel-guide"}).status_code == 422


def test_filename_is_sanitized_and_temporary_file_is_removed(client, monkeypatch):
    original_parse = MarkdownParser.parse
    seen = []

    def inspect_path(self, path):
        assert path.is_file()
        seen.append(path)
        return original_parse(self, path)

    monkeypatch.setattr(MarkdownParser, "parse", inspect_path)
    body = upload(client, "正文。", "../../sensitive/guide.md").json()
    assert body["filename"] == "guide.md"
    assert body["source_uri"] == "travel-guide/guide.md"
    assert len(seen) == 1 and not seen[0].exists() and not seen[0].parent.exists()


@pytest.fixture
def docx_bytes():
    docx = pytest.importorskip("docx")

    def create(headings=True, body=True):
        doc = docx.Document()
        if headings:
            doc.add_heading("标题😀", level=1)
        if body:
            doc.add_paragraph("  第一段😀  ")
            doc.add_paragraph("第二段")
        stream = io.BytesIO()
        doc.save(stream)
        return stream.getvalue()

    return create


def test_docx_canonical_source_and_ids_match_existing_parser(client, docx_bytes, tmp_path):
    from quarry.ingest.parsers.docx import DocxParser

    raw = docx_bytes()
    response = upload(client, raw, "guide.docx")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["source_kind"] == "canonical" and body["parser_tier"] == "B"
    assert body["source_text"] == "标题😀\n第一段😀\n第二段"
    assert body["document_sha256"] == hashlib.sha256(raw).hexdigest()
    assert any("canonical" in warning and "页码" in warning for warning in body["warnings"])
    assert_verified(body)
    path = tmp_path / "reference.docx"
    path.write_bytes(raw)
    section = DocxParser().parse(path)[0]
    assert body["sections"][0]["content"] == section.content
    assert body["sections"][0]["parent_id"] == make_chunk_id(
        "travel-guide", "travel-guide/guide.docx", section.heading_path, section.content,
    )


@pytest.mark.parametrize(("headings", "body"), [(False, True), (True, False), (False, False)])
def test_docx_without_parseable_body_reports_existing_parser_limit(client, docx_bytes, headings, body):
    response = upload(client, docx_bytes(headings=headings, body=body), "no-body.docx")
    assert response.status_code == 400
    assert "内容" in response.json()["detail"]


def zip_bytes(entries, compression=zipfile.ZIP_DEFLATED):
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w", compression=compression) as archive:
        for name, value in entries.items():
            archive.writestr(name, value)
    return stream.getvalue()


def test_zip_disguised_as_docx_and_malformed_opc_are_rejected(client):
    wrong = upload(client, zip_bytes({"test.txt": "hello"}), "fake.docx")
    assert wrong.status_code == 400 and "缺少" in wrong.json()["detail"]
    broken = upload(client, zip_bytes({"[Content_Types].xml": "invalid xml",
                                      "word/document.xml": "invalid xml"}), "broken.docx")
    assert broken.status_code == 400 and "结构" in broken.json()["detail"]


def test_docx_zip_ratio_expansion_and_member_count_protection(client):
    entries = {"[Content_Types].xml": "<Types/>", "word/document.xml": "x" * 200000}
    ratio = upload(client, zip_bytes(entries), "bomb.docx")
    assert ratio.status_code == 400 and "压缩比" in ratio.json()["detail"]
    entries["word/document.xml"] = "<document/>"
    entries.update({f"entry-{i}": "x" for i in range(routes.MAX_DOCX_MEMBERS)})
    count = upload(client, zip_bytes(entries), "many.docx")
    assert count.status_code == 400 and "条目过多" in count.json()["detail"]
    # ZIP directory advertises an excessive expanded total while upload is small.
    expanded = {"[Content_Types].xml": "<Types/>",
                "word/document.xml": "x" * (routes.MAX_DOCX_EXPANDED_BYTES + 1)}
    total = upload(client, zip_bytes(expanded), "expanded.docx")
    assert total.status_code == 400 and "16 MiB" in total.json()["detail"]


def test_docx_xml_entities_are_rejected_before_parser(client):
    data = zip_bytes({"[Content_Types].xml": '<!DOCTYPE Types [<!ENTITY x "payload">]><Types/>',
                      "word/document.xml": "<document/>"})
    response = upload(client, data, "entities.docx")
    assert response.status_code == 400 and "实体" in response.json()["detail"]


def test_standalone_health_redirect_and_absolute_static_mount(client, monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    assert demo.WEB_ROOT.is_absolute()
    response = client.get("/", follow_redirects=False)
    assert response.status_code == 307
    assert response.headers["location"] == "/web/demo.html"
    # An existing static asset still works from outside the project directory.
    assert client.get("/web/debug.html").status_code == 200
    health = client.get("/healthz")
    assert health.status_code == 200
    assert health.json() == {"status": "ok", "service": "quarry-demo", "mode": "demo",
                             "demo_enabled": True}
    assert "checks" not in health.json()


def test_real_search_route_uses_public_collection_and_production_pipeline(
    client, monkeypatch, backend_config,
):
    from types import SimpleNamespace

    from quarry import pipeline
    from quarry.api import models
    from quarry.api.routers import demo as search_routes
    from quarry.infra import db

    monkeypatch.setattr(search_routes, "get_settings",
                        lambda: SimpleNamespace(api_request_timeout_s=1))
    calls = {}

    async def fake_init_pool():
        calls["pool"] = True

    async def fake_search(collection, query, **kwargs):
        calls.update(collection=collection, query=query, **kwargs)
        return object()

    monkeypatch.setattr(db, "init_pool", fake_init_pool)
    monkeypatch.setattr(pipeline, "search_evidence", fake_search)
    monkeypatch.setattr(models, "to_payload", lambda result, request_id:
                        {"request_id": request_id, "evidences": []})

    response = client.post("/demo/api/search", json={"query":"  青岛站地址在哪？ ","top_k":3})
    assert response.status_code == 200, response.text
    assert calls["collection"] == "travel-guide"
    assert calls["query"] == "青岛站地址在哪？"
    assert calls["caller_labels"] == ["public"]
    assert calls["top_k"] == 3
    assert calls["pool"] is True


def test_production_disables_standalone_api_ui_and_docs(client, monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    for path in ["/", "/web/debug.html", "/docs", "/openapi.json"]:
        assert client.get(path).status_code == 403
    assert upload(client, "正文").status_code == 403
    assert client.post("/demo/api/search", json={"query":"青岛站地址"}).status_code == 403
    assert client.get("/healthz").json()["demo_enabled"] is False
    assert client.get("/healthz").json()["status"] == "disabled"


def test_invalid_app_env_fails_closed_without_echoing_config(client, monkeypatch):
    monkeypatch.setenv("APP_ENV", "invalid-sensitive-value")
    response = upload(client, "正文")
    assert response.status_code == 503
    assert "invalid-sensitive-value" not in response.text


def test_router_retains_real_get_settings_gate_when_registered_elsewhere():
    host = FastAPI()
    host.include_router(routes.router)
    host.dependency_overrides[get_settings] = lambda: SimpleNamespace(app_env="production")
    with TestClient(host) as client:
        assert upload(client, "正文").status_code == 403
        host.dependency_overrides[get_settings] = lambda: SimpleNamespace(app_env="development")
        assert upload(client, "正文").status_code == 200


def test_standalone_import_and_parse_need_no_service_credentials_or_imports(tmp_path):
    env = {key: value for key, value in os.environ.items()
           if not key.startswith(("POSTGRES_", "LLM_", "MODEL_", "REDIS_"))}
    env["APP_ENV"] = "development"
    env["PYTHONPATH"] = str(demo.PROJECT_ROOT)
    # A broken .env is intentionally present: the standalone app must never load it.
    (tmp_path / ".env").write_text("APP_ENV=production\nPOSTGRES_PASSWORD=do-not-load\n")
    code = (
        "import sys; from fastapi.testclient import TestClient; "
        "from quarry.api.demo import app; "
        "assert not any(n in sys.modules for n in "
        "['quarry.api.app', 'quarry.infra.db', 'quarry.infra.embed', 'redis', 'asyncpg', 'openai']); "
        "client=TestClient(app); assert client.get('/healthz').status_code == 200; "
        "r=client.post('/demo/api/parse',files={'file':('a.txt',b'content')}); "
        "assert r.status_code == 200, r.text"
    )
    result = subprocess.run([sys.executable, "-c", code], cwd=tmp_path, env=env,
                            capture_output=True, text=True, timeout=30, check=False)
    assert result.returncode == 0, result.stderr


def test_main_app_demo_integration_and_production_asset_gate(monkeypatch, backend_config):
    from quarry.api import app as main

    settings = SimpleNamespace(app_env="development")
    monkeypatch.setattr(main, "get_settings", lambda: settings)
    previous = main.app.dependency_overrides.get(get_settings)
    main.app.dependency_overrides[get_settings] = lambda: settings
    try:
        # No context manager: deliberately do not start the DB/Redis lifespan.
        with_db_lifespan_disabled = TestClient(main.app)
        assert "/demo/api/parse" in main.app.openapi()["paths"]
        assert "/demo/api/search" in main.app.openapi()["paths"]
        response = upload(with_db_lifespan_disabled, "# Demo\n\n## Section\n\n正文😀")
        assert response.status_code == 200
        assert_verified(response.json())
        assert response.headers["X-Request-Id"]
        for asset in ["demo.html", "demo.css", "demo-search.css", "demo.js"]:
            assert with_db_lifespan_disabled.get(f"/web/{asset}").status_code == 200
        settings.app_env = "production"
        for asset in ["demo.html", "demo.css", "demo-search.css", "demo.js", "Demo.html"]:
            response = with_db_lifespan_disabled.get(f"/web/{asset}")
            assert response.status_code == 403
            assert response.json()["error"]["code"] == "forbidden"
        assert upload(with_db_lifespan_disabled, "正文").status_code == 403
        # Existing resources remain available; no change to the original debugger.
        assert with_db_lifespan_disabled.get("/web/debug.html").status_code == 200
    finally:
        if previous is None:
            main.app.dependency_overrides.pop(get_settings, None)
        else:
            main.app.dependency_overrides[get_settings] = previous
