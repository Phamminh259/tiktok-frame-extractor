"""Lưu cấu hình runtime phía backend. API key KHÔNG BAO GIỜ trả về frontend (chỉ trả bản che)."""
from __future__ import annotations

import json
import threading
import time
from collections import deque
from dataclasses import asdict, dataclass

from .config import config
from .errors import LOCAL_RATE_LIMIT, AppError

SETTINGS_FILE = config.data_dir / "settings.json"

ANALYSIS_MODELS = ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.5-flash-lite", "gemini-3-pro-preview"]
EDIT_MODELS = ["gemini-2.5-flash-image", "gemini-3-pro-image-preview"]


@dataclass
class RuntimeSettings:
    api_key: str = ""
    analysis_model: str = config.analysis_model
    edit_model: str = config.edit_model
    timeout_seconds: int = config.timeout_seconds
    max_calls_per_minute: int = config.max_calls_per_minute
    max_calls_per_day: int = config.max_calls_per_day


class SettingsStore:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._s = RuntimeSettings()
        if SETTINGS_FILE.exists():
            try:
                data = json.loads(SETTINGS_FILE.read_text("utf-8"))
                for k, v in data.items():
                    if hasattr(self._s, k):
                        setattr(self._s, k, v)
            except Exception:
                pass  # file hỏng -> dùng mặc định, không crash

    @property
    def settings(self) -> RuntimeSettings:
        return self._s

    def effective_key(self) -> tuple[str, str]:
        """Trả (key, nguồn). Key nhập trên UI ưu tiên hơn biến môi trường."""
        if self._s.api_key:
            return self._s.api_key, "settings"
        if config.gemini_api_key:
            return config.gemini_api_key, "env"
        return "", "none"

    def update(self, **kw) -> None:
        with self._lock:
            for k, v in kw.items():
                if v is not None and hasattr(self._s, k):
                    setattr(self._s, k, v)
            SETTINGS_FILE.write_text(json.dumps(asdict(self._s), ensure_ascii=False, indent=2), "utf-8")

    def public(self) -> dict:
        key, source = self.effective_key()
        masked = f"{key[:4]}••••••••{key[-4:]}" if len(key) >= 10 else ("••••" if key else "")
        return {
            "has_api_key": bool(key),
            "api_key_masked": masked,
            "api_key_source": source,
            "analysis_model": self._s.analysis_model,
            "edit_model": self._s.edit_model,
            "timeout_seconds": self._s.timeout_seconds,
            "max_calls_per_minute": self._s.max_calls_per_minute,
            "max_calls_per_day": self._s.max_calls_per_day,
            "available_analysis_models": ANALYSIS_MODELS,
            "available_edit_models": EDIT_MODELS,
            "usage": rate_limiter.usage(),
        }


class RateLimiter:
    """Giới hạn số lần gọi Gemini trong bộ nhớ (theo phút và theo ngày)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._minute: deque[float] = deque()
        self._day: deque[float] = deque()

    def _trim(self, now: float) -> None:
        while self._minute and now - self._minute[0] > 60:
            self._minute.popleft()
        while self._day and now - self._day[0] > 86400:
            self._day.popleft()

    def acquire(self) -> None:
        s = settings_store.settings
        with self._lock:
            now = time.time()
            self._trim(now)
            if len(self._minute) >= s.max_calls_per_minute:
                wait = int(60 - (now - self._minute[0])) + 1
                raise AppError(LOCAL_RATE_LIMIT, f"Đã đạt giới hạn {s.max_calls_per_minute} lần gọi Gemini/phút.", 429,
                               hint=f"Vui lòng chờ khoảng {wait} giây hoặc tăng giới hạn trong Cài đặt.")
            if len(self._day) >= s.max_calls_per_day:
                raise AppError(LOCAL_RATE_LIMIT, f"Đã đạt giới hạn {s.max_calls_per_day} lần gọi Gemini/ngày.", 429,
                               hint="Tăng giới hạn trong Cài đặt hoặc thử lại sau.")
            self._minute.append(now)
            self._day.append(now)

    def usage(self) -> dict:
        with self._lock:
            self._trim(time.time())
            return {"last_minute": len(self._minute), "last_24h": len(self._day)}


settings_store = SettingsStore()
rate_limiter = RateLimiter()
