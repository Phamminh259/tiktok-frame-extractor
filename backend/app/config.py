"""Cấu hình đọc từ biến môi trường (.env). Không hardcode API key."""
from __future__ import annotations

import os
import shutil
import tempfile
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, "") or default)
    except ValueError:
        return default


@dataclass(frozen=True)
class Config:
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "").strip()
    analysis_model: str = os.getenv("GEMINI_ANALYSIS_MODEL", "gemini-2.5-flash").strip()
    edit_model: str = os.getenv("GEMINI_EDIT_MODEL", "gemini-2.5-flash-image").strip()
    timeout_seconds: int = _int("GEMINI_TIMEOUT_SECONDS", 90)
    max_calls_per_minute: int = _int("GEMINI_MAX_CALLS_PER_MINUTE", 10)
    max_calls_per_day: int = _int("GEMINI_MAX_CALLS_PER_DAY", 200)
    ffmpeg_path: str = os.getenv("FFMPEG_PATH", "").strip() or (shutil.which("ffmpeg") or "ffmpeg")
    ffprobe_path: str = os.getenv("FFPROBE_PATH", "").strip() or (shutil.which("ffprobe") or "ffprobe")
    temp_dir: Path = Path(os.getenv("TEMP_DIR", "").strip() or tempfile.gettempdir()) / "tiktok_frame_extractor"
    temp_ttl_minutes: int = _int("TEMP_TTL_MINUTES", 30)
    data_dir: Path = BASE_DIR / "data"
    cors_origins: list[str] = field(
        default_factory=lambda: [
            o.strip()
            for o in os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
            if o.strip()
        ]
    )


config = Config()
config.temp_dir.mkdir(parents=True, exist_ok=True)
config.data_dir.mkdir(parents=True, exist_ok=True)
