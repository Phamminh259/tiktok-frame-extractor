"""Truy xuất metadata + URL luồng video TikTok bằng yt-dlp (KHÔNG tải video về đĩa)."""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urlparse

from .. import errors as E
from ..errors import AppError

ALLOWED_HOSTS = ("tiktok.com", "www.tiktok.com", "m.tiktok.com", "vm.tiktok.com", "vt.tiktok.com")
VIDEO_PATH = re.compile(r"^/@[\w.\-]+/(video|photo)/\d+")
SHORT_PATH = re.compile(r"^/[A-Za-z0-9]+/?$")


@dataclass
class VideoSource:
    url: str
    stream_url: str
    headers: dict[str, str] = field(default_factory=dict)
    duration: float | None = None
    width: int | None = None
    height: int | None = None
    title: str = ""
    uploader: str = ""
    video_id: str = ""
    thumbnail: str = ""
    formats: list[dict] = field(default_factory=list)
    ydl: Any = None

    def close(self) -> None:
        if self.ydl is not None:
            try:
                self.ydl.close()
            except Exception:
                pass
            self.ydl = None


def validate_url(raw: str) -> str:
    url = (raw or "").strip()
    if not url:
        raise AppError(E.INVALID_URL, "Vui lòng nhập link TikTok.")
    if not re.match(r"^https?://", url, re.I):
        url = "https://" + url
    try:
        p = urlparse(url)
    except Exception:
        raise AppError(E.INVALID_URL, "Link không đúng định dạng URL.")
    host = (p.hostname or "").lower()
    if host not in ALLOWED_HOSTS and not host.endswith(".tiktok.com"):
        raise AppError(E.INVALID_URL, "Đây không phải link TikTok.", hint="Ví dụ: https://www.tiktok.com/@user/video/1234567890")
    if host in ("vm.tiktok.com", "vt.tiktok.com"):
        if not SHORT_PATH.match(p.path):
            raise AppError(E.INVALID_URL, "Link rút gọn TikTok không hợp lệ.")
    elif "/photo/" in p.path:
        raise AppError(E.INVALID_URL, "Bài đăng dạng ảnh (photo slideshow) không phải video, không thể trích xuất frame.")
    elif not VIDEO_PATH.match(p.path) and not p.path.startswith("/t/"):
        raise AppError(E.INVALID_URL, "Link TikTok không trỏ tới một video.", hint="Link cần có dạng /@tên_kênh/video/<id>.")
    return url


def _map_ytdlp_error(msg: str) -> AppError:
    m = msg.lower()
    if "private" in m or "status code 10222" in m:
        return AppError(E.VIDEO_PRIVATE, "Video đang ở chế độ riêng tư, không thể truy cập.", 403)
    if any(k in m for k in ("not available", "unavailable", "removed", "deleted", "10204", "does not exist", "404")):
        return AppError(E.VIDEO_DELETED, "Video đã bị xóa hoặc không còn tồn tại.", 404)
    if any(k in m for k in ("unable to resolve", "getaddrinfo", "connection", "timed out", "network", "ssl")):
        return AppError(E.NETWORK_ERROR, "Không kết nối được tới TikTok. Vui lòng kiểm tra mạng.", 503)
    if any(k in m for k in ("unable to extract", "unsupported url", "json", "webpage", "universal data")):
        return AppError(E.EXTRACTOR_CHANGED, "TikTok có thể đã thay đổi cơ chế truy xuất.", 502,
                        hint="Cập nhật yt-dlp: mở terminal và chạy  pip install -U yt-dlp")
    return AppError(E.VIDEO_FETCH_FAILED, "Không truy xuất được video từ TikTok.", 502, hint=msg[:300])


def resolve_video(url: str) -> VideoSource:
    try:
        import yt_dlp
    except ImportError:
        raise AppError(E.VIDEO_FETCH_FAILED, "Thiếu thư viện yt-dlp trên backend.", 500, hint="pip install -r requirements.txt")

    opts = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,  # chỉ lấy metadata + URL luồng
        "noplaylist": True,
        "format": "best[vcodec!=none][vcodec!=audio_only]/best",
        "socket_timeout": 20,
    }
    # Giữ phiên yt-dlp mở (cookie tt_chain_token, header, impersonate) để tải luồng khi FFmpeg bị 403
    ydl = yt_dlp.YoutubeDL(opts)
    try:
        info = ydl.extract_info(url, download=False)
    except Exception as ex:  # yt_dlp.utils.DownloadError & lỗi mạng
        ydl.close()
        raise _map_ytdlp_error(str(ex)) from ex

    if not info:
        ydl.close()
        raise AppError(E.VIDEO_FETCH_FAILED, "TikTok không trả về dữ liệu video.", 502)

    fmt = info
    if info.get("requested_formats"):
        fmt = next((f for f in info["requested_formats"] if f.get("vcodec") not in (None, "none")), info["requested_formats"][0])
    stream_url = fmt.get("url") or info.get("url")
    if not stream_url:
        ydl.close()
        raise AppError(E.EXTRACTOR_CHANGED, "Không tìm thấy luồng video trong dữ liệu TikTok.", 502,
                       hint="Cập nhật yt-dlp: pip install -U yt-dlp")

    # Danh sách format dự phòng (khác CDN), ưu tiên format đã chọn, rồi chất lượng cao -> thấp
    candidates = [f for f in (info.get("formats") or []) if f.get("url") and f.get("vcodec") not in (None, "none")]
    candidates.sort(key=lambda f: (f.get("height") or 0, f.get("tbr") or 0), reverse=True)
    candidates = [fmt] + [f for f in candidates if f.get("url") != stream_url]

    return VideoSource(
        url=url,
        stream_url=stream_url,
        headers=build_headers(ydl, fmt, info),
        duration=float(info["duration"]) if info.get("duration") else None,
        width=fmt.get("width") or info.get("width"),
        height=fmt.get("height") or info.get("height"),
        title=(info.get("title") or info.get("description") or "")[:200],
        uploader=info.get("uploader") or info.get("channel") or "",
        video_id=str(info.get("id") or ""),
        thumbnail=info.get("thumbnail") or "",
        formats=candidates,
        ydl=ydl,
    )


_COOKIE_ATTRS = {"domain", "path", "expires", "max-age", "secure", "httponly", "samesite", "priority", "partitioned"}


def _clean_cookie_string(raw: str) -> str:
    """Trường 'cookies' của yt-dlp có dạng Set-Cookie (kèm Domain/Path/Expires) -> chuyển thành header Cookie hợp lệ."""
    pairs = []
    for part in raw.split(";"):
        if "=" not in part:
            continue
        k, v = part.strip().split("=", 1)
        if k.strip().lower() not in _COOKIE_ATTRS and k.strip():
            pairs.append(f"{k.strip()}={v.strip()}")
    return "; ".join(dict.fromkeys(pairs))


def build_headers(ydl: Any, fmt: dict, info: dict) -> dict[str, str]:
    headers = dict(fmt.get("http_headers") or info.get("http_headers") or {})
    headers.pop("Cookie", None)
    cookie = ""
    try:  # cookie jar của phiên yt-dlp là nguồn chính xác nhất
        cookie = ydl.cookiejar.get_cookie_header(fmt.get("url") or info.get("url"))
    except Exception:
        cookie = ""
    if not cookie:
        raw = fmt.get("cookies") or info.get("cookies")
        if isinstance(raw, str):
            cookie = _clean_cookie_string(raw)
    if cookie:
        headers["Cookie"] = cookie
    headers.setdefault("Referer", "https://www.tiktok.com/")
    return headers


def _open(ydl: Any, url: str, headers: dict[str, str]):
    """Mở URL bằng network stack của yt-dlp; thử giả lập trình duyệt (curl_cffi) trước nếu có."""
    from yt_dlp.networking import Request

    hdrs = {k: v for k, v in headers.items() if k.lower() != "cookie"}  # cookie lấy tự động từ jar
    try:
        from yt_dlp.networking.impersonate import ImpersonateTarget

        return ydl.urlopen(Request(url, headers=hdrs, extensions={"impersonate": ImpersonateTarget("chrome")}))
    except Exception:
        pass  # chưa cài curl_cffi hoặc bị chặn -> thử request thường
    return ydl.urlopen(Request(url, headers=hdrs))


def fetch_video_bytes(src: VideoSource, max_bytes: int = 200 * 1024 * 1024) -> bytes:
    """Tải luồng video VÀO BỘ NHỚ (không ghi đĩa) qua phiên yt-dlp. Thử lần lượt các format/CDN."""
    if src.ydl is None:
        raise AppError(E.VIDEO_FETCH_FAILED, "Phiên truy xuất video đã đóng.", 500)
    errors: list[str] = []
    for f in src.formats[:4] or [{"url": src.stream_url}]:
        try:
            resp = _open(src.ydl, f["url"], dict(f.get("http_headers") or src.headers))
            buf = bytearray()
            while True:
                chunk = resp.read(256 * 1024)
                if not chunk:
                    break
                buf += chunk
                if len(buf) > max_bytes:
                    raise AppError(E.VIDEO_FETCH_FAILED, "Video quá lớn để xử lý trong bộ nhớ.", 413)
            if len(buf) < 1024:
                raise ValueError("dữ liệu rỗng")
            return bytes(buf)
        except AppError:
            raise
        except Exception as ex:
            errors.append(str(ex)[:150])
    msg = " | ".join(errors).lower()
    if "403" in msg or "forbidden" in msg:
        raise AppError(E.STREAM_FORBIDDEN, "TikTok từ chối truy cập luồng video (403) cả khi thử lại qua yt-dlp.", 502,
                       hint="Chạy: pip install -U \"yt-dlp[default,curl-cffi]\" rồi khởi động lại backend. "
                            "Nếu vẫn lỗi, mạng/IP của bạn có thể bị TikTok hạn chế (thử tắt VPN/proxy).")
    if any(k in msg for k in ("timed out", "connection", "resolve")):
        raise AppError(E.NETWORK_ERROR, "Mất kết nối khi tải luồng video.", 503)
    raise AppError(E.VIDEO_FETCH_FAILED, "Không tải được luồng video.", 502, hint=" | ".join(errors)[:300])
