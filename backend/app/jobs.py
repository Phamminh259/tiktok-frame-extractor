"""Quản lý job xử lý (in-memory) + pipeline 6 bước + dọn file tạm tự động."""
from __future__ import annotations

import asyncio
import base64
import shutil
import threading
import time
import traceback
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from PIL import Image

from . import errors as E
from .config import config
from .editing import apply_edits
from .errors import AppError
from .policy import annotate, validate_actions
from .services import ffmpeg, gemini, imaging, tiktok

STEPS = [
    ("validate", "Đang kiểm tra URL"),
    ("fetch", "Đang truy xuất video"),
    ("extract", "Đang trích xuất frame"),
    ("analyze", "Đang phân tích ảnh bằng Gemini"),
    ("edit", "Đang chỉnh sửa ảnh"),
    ("finalize", "Đang hoàn tất"),
]


@dataclass
class JobOptions:
    url: str
    timestamp: float = 3.0
    format: str = "jpg"
    quality: int = 95
    gemini_mode: str = "analyze_edit"  # off | analyze | analyze_edit
    editor: str = "auto"  # auto | gemini | opencv
    auto_apply: bool = False  # tự áp dụng hành động gợi ý, không dừng ở bước duyệt
    rights_confirmed: bool = False
    logo_description: str = ""
    owned_logo: str | None = None  # data URL ảnh logo mẫu (tùy chọn)


@dataclass
class Job:
    id: str
    options: JobOptions
    created: float = field(default_factory=time.time)
    status: str = "queued"  # queued | running | review | editing | done | error
    step: int = 0
    steps: list[dict] = field(default_factory=lambda: [{"key": k, "label": l, "state": "pending"} for k, l in STEPS])
    video: dict[str, Any] = field(default_factory=dict)
    images: dict[str, dict] = field(default_factory=dict)
    analysis: dict | None = None
    warnings: list[str] = field(default_factory=list)
    error: dict | None = None
    engine: str | None = None
    finished: float | None = None
    last_actions: list[dict] = field(default_factory=list)
    edit_count: int = 0

    @property
    def dir(self) -> Path:
        return config.temp_dir / self.id

    def public(self) -> dict:
        return {
            "id": self.id, "status": self.status, "step": self.step, "steps": self.steps, "video": self.video,
            "images": {k: {kk: vv for kk, vv in v.items() if kk != "path"} | {"url": f"/api/images/{self.id}/{k}"}
                       for k, v in self.images.items()},
            "analysis": self.analysis, "warnings": self.warnings, "error": self.error, "engine": self.engine,
            "last_actions": [{k: v for k, v in a.items() if k != "replace_image"} | {"has_image": bool(a.get("replace_image"))}
                             for a in self.last_actions],
            "edit_count": self.edit_count,
            "created": self.created, "duration_ms": int(((self.finished or time.time()) - self.created) * 1000),
            "options": {k: v for k, v in self.options.__dict__.items() if k != "owned_logo"},
        }


JOBS: dict[str, Job] = {}
_lock = threading.Lock()


def get_job(job_id: str) -> Job:
    job = JOBS.get(job_id)
    if not job:
        raise AppError(E.NOT_FOUND, "Không tìm thấy phiên xử lý (có thể đã hết hạn và bị dọn dẹp).", 404)
    return job


def create_job(opts: JobOptions) -> Job:
    job = Job(id=uuid.uuid4().hex[:16], options=opts)
    job.dir.mkdir(parents=True, exist_ok=True)
    with _lock:
        JOBS[job.id] = job
    asyncio.get_running_loop().run_in_executor(None, _run, job)
    return job


def _set(job: Job, idx: int, state: str, detail: str | None = None) -> None:
    job.step = idx + 1
    job.steps[idx]["state"] = state
    if detail:
        job.steps[idx]["detail"] = detail


def _decode_logo(data_url: str | None) -> bytes | None:
    if not data_url:
        return None
    try:
        b64 = data_url.split(",", 1)[1] if "," in data_url else data_url
        raw = base64.b64decode(b64)
        if len(raw) > 3 * 1024 * 1024:
            return None
        return imaging.to_png_bytes(imaging.load_bytes(raw))
    except Exception:
        return None


def _run(job: Job) -> None:
    o = job.options
    job.status = "running"
    current = 0
    try:
        # 1. Kiểm tra URL
        _set(job, 0, "active")
        url = tiktok.validate_url(o.url)
        if not (0 <= o.timestamp <= 600):
            raise AppError(E.TIMESTAMP_OUT_OF_RANGE, "Thời điểm trích xuất phải từ 0 đến 600 giây.")
        _set(job, 0, "done")

        # 2. Truy xuất video (chỉ lấy metadata + URL luồng)
        current = 1
        _set(job, 1, "active")
        src = tiktok.resolve_video(url)
        if src.duration is None:
            src.duration = ffmpeg.probe_duration(src.stream_url, src.headers)
        job.video = {"title": src.title, "uploader": src.uploader, "id": src.video_id, "duration": src.duration,
                     "width": src.width, "height": src.height, "url": url}
        if src.duration is not None and o.timestamp >= src.duration:
            src.close()
            suggest = round(max(0.0, min(src.duration / 2, src.duration - 0.3)), 1)
            short = " (video ngắn hơn 3 giây)" if src.duration < 3 and o.timestamp == 3 else ""
            raise AppError(E.TIMESTAMP_OUT_OF_RANGE,
                           f"Video chỉ dài {src.duration:.1f} giây{short}, không có frame tại giây {o.timestamp:g}.",
                           422, hint=f"Thử thời điểm hợp lệ, ví dụ {suggest} giây.",
                           extra={"suggested_timestamp": suggest, "duration": src.duration})
        _set(job, 1, "done", f"{src.duration:.1f}s" if src.duration else None)

        # 3. Trích xuất frame
        current = 2
        _set(job, 2, "active")
        raw_png = job.dir / "frame_raw.png"
        try:
            ffmpeg.extract_frame(src.stream_url, src.headers, o.timestamp, raw_png)
        except AppError as ex:
            if ex.code not in (E.STREAM_FORBIDDEN, E.NETWORK_ERROR):
                raise
            # TikTok chặn FFmpeg đọc trực tiếp -> tải luồng vào bộ nhớ qua phiên yt-dlp (cùng cookie) rồi trích frame
            _set(job, 2, "active", "Bị chặn 403 – thử lại qua phiên yt-dlp")
            data = tiktok.fetch_video_bytes(src)
            try:
                ffmpeg.extract_frame_from_bytes(data, o.timestamp, raw_png, job.dir)
            finally:
                del data
        finally:
            src.close()
        with Image.open(raw_png) as im:
            frame = im.convert("RGB")
        orig_path = imaging.save_as(frame, job.dir / "original", o.format, o.quality)
        job.images["original"] = {"path": str(orig_path), **imaging.meta(orig_path)}
        w, h = frame.size
        r = w / h
        job.video["aspect"] = "9:16" if abs(r - 9 / 16) < 0.03 else "16:9" if abs(r - 16 / 9) < 0.03 else "1:1" if abs(r - 1) < 0.03 else f"{w}:{h}"
        _set(job, 2, "done", f"{w}×{h}")

        # 4. Phân tích Gemini (nhận diện chữ, logo kênh, vật thể)
        current = 3
        if o.gemini_mode == "off":
            _set(job, 3, "skipped", "Đã tắt Gemini")
        else:
            _set(job, 3, "active")
            try:
                analysis = gemini.analyze(raw_png.read_bytes(), o.logo_description, _decode_logo(o.owned_logo))
                analysis["regions"] = annotate(analysis.get("regions", []))
                job.analysis = analysis
                _set(job, 3, "done", f"{len(analysis['regions'])} vùng")
            except AppError as ex:
                _set(job, 3, "error", ex.message)
                job.warnings.append(f"Phân tích Gemini thất bại: {ex.message}" + (f" ({ex.hint})" if ex.hint else ""))

        # 5. Chỉnh sửa: dừng chờ người dùng duyệt (hoặc tự áp dụng gợi ý)
        current = 4
        if o.gemini_mode != "analyze_edit":
            _set(job, 4, "skipped", "Chế độ chỉ phân tích")
        else:
            suggested = [{**r, "action": r["suggested_action"]} for r in (job.analysis or {}).get("regions", [])
                         if r.get("suggested_action") != "keep"]
            if o.auto_apply and o.rights_confirmed and suggested:
                try:
                    _do_edit(job, suggested, o.editor, True, final_step=True)
                    return
                except AppError as ex:  # tự áp dụng lỗi -> chuyển sang duyệt thủ công, không mất ảnh gốc
                    job.warnings.append(f"Tự áp dụng thất bại: {ex.message}" + (f" ({ex.hint})" if ex.hint else ""))
            job.steps[4]["state"] = "waiting"
            job.steps[4]["detail"] = "Chọn Giữ / Xóa / Thay thế cho từng vùng"
            job.step = 5
            job.status = "review"
            return

        _finish(job)
    except AppError as ex:
        _set(job, current, "error", ex.message)
        job.status, job.error = "error", ex.to_dict()
    except Exception as ex:  # không để crash
        traceback.print_exc()
        _set(job, current, "error")
        job.status = "error"
        job.error = {"code": "INTERNAL", "message": "Đã xảy ra lỗi không mong muốn khi xử lý.", "hint": str(ex)[:300]}
    finally:
        job.finished = time.time()


def _finish(job: Job) -> None:
    _set(job, 5, "active")
    _set(job, 5, "done")
    job.status = "done"


def _do_edit(job: Job, regions: list[dict], editor: str, rights_confirmed: bool, final_step: bool = True) -> None:
    """Áp dụng lựa chọn người dùng lên frame gốc (luôn sửa từ ảnh gốc, có thể chỉnh lại nhiều lần)."""
    o = job.options
    edits, warns = validate_actions(regions, job.analysis, rights_confirmed)
    job.warnings = [w for w in job.warnings if not w.startswith(("Engine", "Bỏ qua", "Đã dùng OpenCV"))] + warns
    raw_png = job.dir / "frame_raw.png"
    if not raw_png.exists():
        raise AppError(E.NOT_FOUND, "Frame gốc đã bị dọn dẹp. Hãy phân tích lại video.", 410)
    _set(job, 4, "active", f"{len(edits)} vùng")
    with Image.open(raw_png) as im:
        frame = im.convert("RGB")
    res = apply_edits(frame, edits, editor)
    job.warnings += res.warnings
    edited_path = imaging.save_as(res.image, job.dir / "edited", o.format, o.quality)
    for old in job.dir.glob("edited.*"):
        if old != edited_path:
            old.unlink(missing_ok=True)
    job.images["edited"] = {"path": str(edited_path), **imaging.meta(edited_path), "version": job.edit_count + 1}
    job.engine = res.engine
    job.edit_count += 1
    job.last_actions = regions
    _set(job, 4, "done", res.note)
    if final_step:
        _finish(job)


def _run_edit(job: Job, regions: list[dict], editor: str, rights_confirmed: bool) -> None:
    prev_status = "done" if job.images.get("edited") else "review"
    job.status = "editing"
    job.error = None
    try:
        _do_edit(job, regions, editor, rights_confirmed)
    except AppError as ex:
        _set(job, 4, "error", ex.message)
        job.status, job.error = prev_status, ex.to_dict()
    except Exception as ex:
        traceback.print_exc()
        _set(job, 4, "error")
        job.status = prev_status
        job.error = {"code": "INTERNAL", "message": "Lỗi không mong muốn khi chỉnh sửa ảnh.", "hint": str(ex)[:300]}
    finally:
        job.finished = time.time()


def start_edit(job: Job, regions: list[dict], editor: str, rights_confirmed: bool) -> Job:
    if job.status in ("queued", "running", "editing"):
        raise AppError("BUSY", "Phiên này đang xử lý, vui lòng chờ.", 409)
    if not job.images.get("original"):
        raise AppError(E.NOT_FOUND, "Chưa có frame để chỉnh sửa.", 400)
    validate_actions(regions, job.analysis, rights_confirmed)  # báo lỗi đầu vào ngay
    job.status = "editing"
    asyncio.get_running_loop().run_in_executor(None, _run_edit, job, regions, editor, rights_confirmed)
    return job


async def cleanup_loop() -> None:
    """Xóa ảnh tạm & job quá hạn TEMP_TTL_MINUTES."""
    while True:
        try:
            ttl = config.temp_ttl_minutes * 60
            now = time.time()
            for jid, job in list(JOBS.items()):
                if now - (job.finished or job.created) > ttl and job.status in ("done", "error", "review"):
                    shutil.rmtree(job.dir, ignore_errors=True)
                    JOBS.pop(jid, None)
            for d in config.temp_dir.iterdir():  # thư mục mồ côi (sau khi restart)
                if d.is_dir() and d.name not in JOBS and now - d.stat().st_mtime > ttl:
                    shutil.rmtree(d, ignore_errors=True)
        except Exception:
            traceback.print_exc()
        await asyncio.sleep(120)
