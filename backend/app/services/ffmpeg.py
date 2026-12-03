"""Trích xuất 1 frame trực tiếp từ luồng HTTP bằng FFmpeg.

FFmpeg dùng HTTP range request + input seeking (-ss trước -i) nên chỉ đọc phần dữ liệu
cần thiết quanh thời điểm yêu cầu; video không được ghi xuống đĩa.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

from .. import errors as E
from ..config import config
from ..errors import AppError

# Ẩn cửa sổ console khi chạy trên Windows
_NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0


def _header_args(headers: dict[str, str], url: str = "http") -> list[str]:
    """Header/reconnect chỉ áp dụng cho luồng HTTP(S)."""
    if not url.lower().startswith("http"):
        return []
    args: list[str] = ["-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "4"]
    ua = headers.get("User-Agent")
    if ua:
        args += ["-user_agent", ua]
    rest = "".join(f"{k}: {v}\r\n" for k, v in headers.items() if k.lower() != "user-agent")
    if rest:
        args += ["-headers", rest]
    return args


def _run(cmd: list[str], timeout: int) -> subprocess.CompletedProcess:
    try:
        return subprocess.run(cmd, capture_output=True, timeout=timeout, creationflags=_NO_WINDOW)
    except FileNotFoundError:
        raise AppError(E.FFMPEG_MISSING, "Không tìm thấy FFmpeg trên máy.", 500,
                       hint="Cài FFmpeg (winget install Gyan.FFmpeg) rồi mở lại VS Code, hoặc khai báo FFMPEG_PATH trong backend/.env")
    except subprocess.TimeoutExpired:
        raise AppError(E.NETWORK_ERROR, "FFmpeg xử lý quá lâu (có thể do mạng chậm).", 504)


def probe_duration(stream_url: str, headers: dict[str, str]) -> float | None:
    cmd = [config.ffprobe_path, "-v", "error", *_header_args(headers, stream_url), "-show_entries", "format=duration",
           "-of", "json", stream_url]
    res = _run(cmd, 45)
    if res.returncode != 0:
        return None
    try:
        return float(json.loads(res.stdout.decode("utf-8", "ignore"))["format"]["duration"])
    except Exception:
        return None


def extract_frame(stream_url: str, headers: dict[str, str], timestamp: float, out_png: Path) -> None:
    """Xuất frame PNG (lossless) ở độ phân giải gốc, chuẩn hóa pixel vuông để giữ đúng tỷ lệ khung hình."""
    cmd = [
        config.ffmpeg_path, "-hide_banner", "-loglevel", "error", "-y",
        *_header_args(headers, stream_url),
        "-ss", f"{timestamp:.3f}", "-i", stream_url,
        "-frames:v", "1", "-an",
        "-vf", "scale=trunc(iw*sar/2)*2:ih,setsar=1",
        "-pix_fmt", "rgb24",
        str(out_png),
    ]
    res = _run(cmd, 90)
    if res.returncode != 0 or not out_png.exists() or out_png.stat().st_size == 0:
        err = res.stderr.decode("utf-8", "ignore")[-400:]
        low = err.lower()
        if "403" in low or "forbidden" in low or "401" in low:
            raise AppError(E.STREAM_FORBIDDEN, "TikTok từ chối truy cập luồng video (403).", 502,
                           hint="Thử lại sau vài giây hoặc cập nhật yt-dlp: pip install -U yt-dlp")
        if any(k in low for k in ("timed out", "connection", "resolve", "network")):
            raise AppError(E.NETWORK_ERROR, "Mất kết nối khi đọc luồng video.", 503)
        if not err.strip() or "output file is empty" in low or "nothing was encoded" in low:
            raise AppError(E.FRAME_NOT_FOUND, f"Không có frame tại giây {timestamp:g}.", 422,
                           hint="Hãy chọn thời điểm sớm hơn.")
        raise AppError(E.FRAME_NOT_FOUND, "FFmpeg không trích xuất được frame.", 422, hint=err)


def _frame_cmd(src: str, timestamp: float, out_png: Path, input_seek: bool) -> list[str]:
    seek = ["-ss", f"{timestamp:.3f}"]
    return [config.ffmpeg_path, "-hide_banner", "-loglevel", "error", "-y",
            *(seek if input_seek else []), "-i", src, *([] if input_seek else seek),
            "-frames:v", "1", "-an", "-vf", "scale=trunc(iw*sar/2)*2:ih,setsar=1", "-pix_fmt", "rgb24", str(out_png)]


def extract_frame_from_bytes(data: bytes, timestamp: float, out_png: Path, work_dir: Path) -> None:
    """Trích frame từ video nằm trong bộ nhớ: đưa qua stdin (pipe), không ghi video ra đĩa.
    Chỉ khi MP4 đặt 'moov' ở cuối file (không đọc được qua pipe) mới ghi file tạm và xóa ngay sau khi xong."""
    out_png.unlink(missing_ok=True)
    try:
        res = subprocess.run(_frame_cmd("pipe:0", timestamp, out_png, input_seek=False), input=data,
                             capture_output=True, timeout=120, creationflags=_NO_WINDOW)
    except FileNotFoundError:
        raise AppError(E.FFMPEG_MISSING, "Không tìm thấy FFmpeg trên máy.", 500,
                       hint="Cài FFmpeg (winget install Gyan.FFmpeg) hoặc khai báo FFMPEG_PATH trong backend/.env")
    except subprocess.TimeoutExpired:
        raise AppError(E.NETWORK_ERROR, "FFmpeg xử lý quá lâu.", 504)
    if res.returncode == 0 and out_png.exists() and out_png.stat().st_size > 0:
        return

    tmp = work_dir / "_stream.tmp.mp4"
    try:
        tmp.write_bytes(data)
        res = _run(_frame_cmd(str(tmp), timestamp, out_png, input_seek=True), 90)
    finally:
        tmp.unlink(missing_ok=True)  # không giữ video trên đĩa
    if res.returncode != 0 or not out_png.exists() or out_png.stat().st_size == 0:
        err = res.stderr.decode("utf-8", "ignore")[-300:]
        raise AppError(E.FRAME_NOT_FOUND, f"Không trích xuất được frame tại giây {timestamp:g}.", 422,
                       hint=err or "Hãy chọn thời điểm sớm hơn.")
