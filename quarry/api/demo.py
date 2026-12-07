"""Standalone parsing and local retrieval demo.

Parsing and startup remain independent of the DB/Redis/model lifecycle. The real
search endpoint loads full settings and opens PostgreSQL only when a query runs.
"""
from __future__ import annotations

import sys
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import ValidationError
from pydantic_settings import BaseSettings, SettingsConfigDict

from quarry.api.routers.demo import require_demo, router

PROJECT_ROOT = Path(__file__).resolve().parents[2]
WEB_ROOT = PROJECT_ROOT / "quarry" / "web"


class _DemoSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=None, extra="ignore")
    app_env: Literal["development", "production"] = "development"


def _demo_settings() -> _DemoSettings:
    try:
        return _DemoSettings()
    except ValidationError as exc:
        raise HTTPException(503, "Demo 的 APP_ENV 配置无效") from exc


async def _lifespan(app: FastAPI):
    yield
    db_module = sys.modules.get("quarry.infra.db")
    if db_module is not None:
        await db_module.close_pool()


def _require_demo() -> None:
    _demo_settings()


app = FastAPI(title="quarry parsing demo", version="1.0", lifespan=_lifespan)
# Keep parsing independent from full service settings; only the local search route
# loads them when a real query is requested.
app.dependency_overrides[require_demo] = _require_demo
app.include_router(router)
app.mount("/web", StaticFiles(directory=str(WEB_ROOT), html=True), name="web")


@app.middleware("http")
async def development_only(request: Request, call_next):
    """Also protect static assets and docs when the standalone app is in production."""
    try:
        settings = _demo_settings()
    except HTTPException as exc:
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})
    if request.url.path != "/healthz" and settings.app_env != "development":
        return JSONResponse(status_code=403,
                            content={"detail": "Demo 仅在 development 环境开放"})
    return await call_next(request)


@app.get("/", include_in_schema=False)
async def index() -> RedirectResponse:
    return RedirectResponse("/web/demo.html")


@app.get("/healthz")
async def healthz() -> dict:
    enabled = _demo_settings().app_env == "development"
    return {"status": "ok" if enabled else "disabled", "service": "quarry-demo",
            "mode": "demo", "demo_enabled": enabled}
