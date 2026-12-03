"""Tiện ích ảnh: chuyển định dạng, đọc metadata, khớp kích thước."""
from __future__ import annotations

import io
from pathlib import Path

from PIL import Image

from .. import errors as E
from ..errors import AppError

FORMATS = {"jpg": ("JPEG", "image/jpeg"), "png": ("PNG", "image/png"), "webp": ("WEBP", "image/webp")}


def save_as(img: Image.Image, path_no_ext: Path, fmt: str, quality: int) -> Path:
    fmt = fmt.lower()
    if fmt not in FORMATS:
        fmt = "jpg"
    pil_fmt, _ = FORMATS[fmt]
    out = path_no_ext.with_suffix("." + fmt)
    try:
        im = img.convert("RGB") if pil_fmt == "JPEG" else img
        params: dict = {}
        if pil_fmt == "JPEG":
            params = {"quality": quality, "subsampling": 0 if quality >= 90 else 2, "optimize": True}
        elif pil_fmt == "WEBP":
            params = {"quality": quality, "method": 6}
        elif pil_fmt == "PNG":
            params = {"optimize": True}
        im.save(out, pil_fmt, **params)
    except Exception as ex:
        raise AppError(E.IMAGE_PROCESS_FAILED, "Không thể lưu ảnh ở định dạng đã chọn.", 500, hint=str(ex))
    return out


def meta(path: Path) -> dict:
    with Image.open(path) as im:
        w, h = im.size
    ext = path.suffix.lstrip(".").lower()
    return {"width": w, "height": h, "bytes": path.stat().st_size, "format": ext.upper(),
            "mime": FORMATS.get(ext, ("", "application/octet-stream"))[1]}


def load_bytes(data: bytes) -> Image.Image:
    try:
        im = Image.open(io.BytesIO(data))
        im.load()
        return im
    except Exception as ex:
        raise AppError(E.IMAGE_PROCESS_FAILED, "Dữ liệu ảnh trả về không hợp lệ.", 502, hint=str(ex))


def match_size(edited: Image.Image, original: Image.Image) -> Image.Image:
    """Model sinh ảnh có thể trả kích thước khác -> đưa về đúng kích thước & tỷ lệ gốc."""
    if edited.size == original.size:
        return edited
    ow, oh = original.size
    ew, eh = edited.size
    o_ratio, e_ratio = ow / oh, ew / eh
    if abs(o_ratio - e_ratio) > 0.01:  # cắt giữa cho đúng tỷ lệ trước khi resize
        if e_ratio > o_ratio:
            nw = int(eh * o_ratio)
            x = (ew - nw) // 2
            edited = edited.crop((x, 0, x + nw, eh))
        else:
            nh = int(ew / o_ratio)
            y = (eh - nh) // 2
            edited = edited.crop((0, y, ew, y + nh))
    return edited.resize((ow, oh), Image.LANCZOS)


def to_png_bytes(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.convert("RGB").save(buf, "PNG")
    return buf.getvalue()
