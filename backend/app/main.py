"""FastAPI entrypoint. Chạy: uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"""
from __future__ import annotations

import asyncio
import shutil
import subprocess
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field

from . import errors as E
from .config import config
from .errors import AppError
from .jobs import JobOptions, cleanup_loop, create_job, get_job, start_edit
from .services import gemini
from .settings_store import ANALYSIS_MODELS, EDIT_MODELS, settings_store


@asynccontextmanager
async def lifespan(_: FastAPI):
    task = asyncio.create_task(cleanup_loop())
    yield
    task.cancel()


app = FastAPI(title="TikTok Frame Extractor & Gemini Image Editor API", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=config.cors_origins, allow_methods=["*"], allow_headers=["*"])


@app.exception_handler(AppError)
async def app_error_handler(_: Request, ex: AppError):
    return JSONResponse(status_code=ex.status, content={"error": ex.to_dict()})


@app.exception_handler(RequestValidationError)
async def validation_handler(_: Request, ex: RequestValidationError):
    first = ex.errors()[0] if ex.errors() else {}
    field = ".".join(str(x) for x in first.get("loc", [])[1:])
    return JSONResponse(status_code=422, content={"error": {
        "code": "VALIDATION", "message": f"Dữ liệu không hợp lệ ở trường '{field}'.", "hint": first.get("msg")}})


@app.exception_handler(Exception)
async def unhandled(_: Request, ex: Exception):
    return JSONResponse(status_code=500, content={"error": {
        "code": "INTERNAL", "message": "Lỗi máy chủ không mong muốn.", "hint": str(ex)[:300]}})


# ---------- Schemas ----------
class ProcessRequest(BaseModel):
    url: str = Field(min_length=8, max_length=500)
    timestamp: float = Field(3.0, ge=0, le=600)
    format: Literal["jpg", "png", "webp"] = "jpg"
    quality: int = Field(95, ge=50, le=100)
    gemini_mode: Literal["off", "analyze", "analyze_edit"] = "analyze_edit"
    editor: Literal["auto", "gemini", "opencv"] = "auto"
    auto_apply: bool = False
    rights_confirmed: bool = False
    logo_description: str = Field("", max_length=300)
    owned_logo: str | None = Field(None, max_length=4_500_000)


class RegionAction(BaseModel):
    id: str = Field(max_length=40)
    label: str = Field("", max_length=200)
    type: str = Field("other", max_length=40)
    box_2d: list[float] = Field(min_length=4, max_length=4)
    action: Literal["keep", "remove", "replace"] = "keep"
    text_content: str | None = Field(None, max_length=500)
    replace_text: str | None = Field(None, max_length=200)
    replace_image: str | None = Field(None, max_length=7_000_000)
    locked: bool = False


class EditRequest(BaseModel):
    regions: list[RegionAction] = Field(max_length=60)
    editor: Literal["auto", "gemini", "opencv"] = "auto"
    rights_confirmed: bool = False


class SettingsUpdate(BaseModel):
    api_key: str | None = Field(None, max_length=200)
    clear_api_key: bool = False
    analysis_model: str | None = Field(None, max_length=80)
    edit_model: str | None = Field(None, max_length=80)
    timeout_seconds: int | None = Field(None, ge=10, le=600)
    max_calls_per_minute: int | None = Field(None, ge=1, le=1000)
    max_calls_per_day: int | None = Field(None, ge=1, le=100000)


class KeyTest(BaseModel):
    api_key: str | None = Field(None, max_length=200)


# ---------- Routes ----------
@app.get("/api/health")
def health():
    def ok(cmd: str) -> bool:
        if not shutil.which(cmd) and not Path(cmd).exists():
            return False
        try:
            return subprocess.run([cmd, "-version"], capture_output=True, timeout=10).returncode == 0
        except Exception:
            return False

    try:
        import yt_dlp
        ytv = yt_dlp.version.__version__
    except Exception:
        ytv = None
    return {"ok": True, "ffmpeg": ok(config.ffmpeg_path), "ffprobe": ok(config.ffprobe_path), "yt_dlp": ytv,
            "gemini_configured": settings_store.effective_key()[0] != ""}


@app.post("/api/process")
async def process(req: ProcessRequest):
    job = create_job(JobOptions(**req.model_dump()))
    return job.public()


@app.get("/api/jobs/{job_id}")
def job_status(job_id: str):
    return get_job(job_id).public()


@app.post("/api/jobs/{job_id}/edit")
async def edit_job(job_id: str, req: EditRequest):
    job = start_edit(get_job(job_id), [r.model_dump() for r in req.regions], req.editor, req.rights_confirmed)
    return job.public()


@app.get("/api/images/{job_id}/{kind}")
def image(job_id: str, kind: Literal["original", "edited"]):
    job = get_job(job_id)
    img = job.images.get(kind)
    if not img or not Path(img["path"]).exists():
        raise AppError(E.NOT_FOUND, "Ảnh không còn tồn tại (đã bị dọn dẹp).", 404)
    return FileResponse(img["path"], media_type=img["mime"], headers={"Cache-Control": "no-store"})


@app.get("/api/settings")
def get_settings():
    return settings_store.public()


@app.put("/api/settings")
def put_settings(body: SettingsUpdate):
    data = body.model_dump(exclude={"clear_api_key"})
    if body.analysis_model and body.analysis_model not in ANALYSIS_MODELS and not body.analysis_model.startswith("gemini-"):
        raise AppError("VALIDATION", "Tên model phân tích không hợp lệ.")
    if body.edit_model and body.edit_model not in EDIT_MODELS and not body.edit_model.startswith("gemini-"):
        raise AppError("VALIDATION", "Tên model chỉnh sửa không hợp lệ.")
    if body.api_key is not None:
        data["api_key"] = body.api_key.strip()
    if body.clear_api_key:
        data["api_key"] = ""
    settings_store.update(**{k: v for k, v in data.items() if v is not None})
    return settings_store.public()


@app.post("/api/settings/test")
def test_settings(body: KeyTest):
    key = (body.api_key or "").strip() or None
    return gemini.test_key(key)
