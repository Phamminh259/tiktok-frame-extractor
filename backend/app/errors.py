"""Lỗi nghiệp vụ có mã + thông báo tiếng Việt thân thiện."""
from __future__ import annotations

from typing import Any


class AppError(Exception):
    def __init__(self, code: str, message: str, status: int = 400, hint: str | None = None, extra: dict[str, Any] | None = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status
        self.hint = hint
        self.extra = extra or {}

    def to_dict(self) -> dict[str, Any]:
        return {"code": self.code, "message": self.message, "hint": self.hint, **self.extra}


# Danh mục mã lỗi dùng chung (frontend có thể dựa vào code để hiển thị)
INVALID_URL = "INVALID_URL"
VIDEO_DELETED = "VIDEO_DELETED"
VIDEO_PRIVATE = "VIDEO_PRIVATE"
VIDEO_FETCH_FAILED = "VIDEO_FETCH_FAILED"
EXTRACTOR_CHANGED = "EXTRACTOR_CHANGED"
STREAM_FORBIDDEN = "STREAM_FORBIDDEN"
NETWORK_ERROR = "NETWORK_ERROR"
TIMESTAMP_OUT_OF_RANGE = "TIMESTAMP_OUT_OF_RANGE"
FRAME_NOT_FOUND = "FRAME_NOT_FOUND"
FFMPEG_MISSING = "FFMPEG_MISSING"
GEMINI_NO_KEY = "GEMINI_NO_KEY"
GEMINI_INVALID_KEY = "GEMINI_INVALID_KEY"
GEMINI_QUOTA = "GEMINI_QUOTA"
GEMINI_NO_IMAGE = "GEMINI_NO_IMAGE"
GEMINI_ERROR = "GEMINI_ERROR"
GEMINI_TIMEOUT = "GEMINI_TIMEOUT"
LOCAL_RATE_LIMIT = "LOCAL_RATE_LIMIT"
IMAGE_PROCESS_FAILED = "IMAGE_PROCESS_FAILED"
NOT_FOUND = "NOT_FOUND"
