"""Áp dụng lựa chọn Giữ / Xóa / Thay thế lên frame.

Thứ tự: (1) engine (Gemini hoặc OpenCV) xóa các vùng 'remove' và thay chữ cho vùng 'replace' + replace_text;
vùng 'replace' bằng ảnh được xóa trước, (2) dán ảnh thay thế vừa khít vào vùng, giữ tỷ lệ.
"""
from __future__ import annotations

import base64
from dataclasses import dataclass

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from .editors import get_editor
from .editors.base import ImageEditor
from .errors import AppError
from .services import imaging


@dataclass
class ApplyResult:
    image: Image.Image
    engine: str
    note: str
    warnings: list[str]


def _load_font(size: int) -> ImageFont.ImageFont:
    for name in ("arialbd.ttf", "arial.ttf", "segoeuib.ttf", "DejaVuSans-Bold.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def _text_color(original: Image.Image, box: tuple[int, int, int, int]) -> tuple[tuple[int, int, int], tuple[int, int, int]]:
    """Ước lượng màu chữ (cụm pixel tương phản nhất với nền) và màu viền."""
    crop = np.asarray(original.crop(box).convert("RGB")).reshape(-1, 3).astype(int)
    if crop.size == 0:
        return (255, 255, 255), (0, 0, 0)
    lum = crop @ np.array([299, 587, 114]) // 1000
    bg = int(np.median(lum))
    far = crop[np.abs(lum - bg) >= np.percentile(np.abs(lum - bg), 90)]
    fg = tuple(int(c) for c in (far.mean(axis=0) if len(far) else crop.mean(axis=0)))
    fg_lum = (fg[0] * 299 + fg[1] * 587 + fg[2] * 114) // 1000
    return fg, ((0, 0, 0) if fg_lum > 128 else (255, 255, 255))


def draw_text_in_box(img: Image.Image, original: Image.Image, box_2d: list[int], text: str) -> Image.Image:
    img = img.convert("RGB").copy()
    w, h = img.size
    x0, y0, x1, y1 = ImageEditor.box_to_pixels(box_2d, w, h, pad=0)
    bw, bh = max(1, x1 - x0), max(1, y1 - y0)
    fill, stroke = _text_color(original, (x0, y0, x1, y1))
    d = ImageDraw.Draw(img)
    size = max(8, int(bh * 0.85))
    while size > 8:
        font = _load_font(size)
        l, t, r, b = d.textbbox((0, 0), text, font=font, stroke_width=max(1, size // 18))
        if r - l <= bw and b - t <= bh:
            break
        size -= max(1, size // 12)
    font = _load_font(size)
    sw = max(1, size // 18)
    l, t, r, b = d.textbbox((0, 0), text, font=font, stroke_width=sw)
    d.text((x0 + (bw - (r - l)) / 2 - l, y0 + (bh - (b - t)) / 2 - t), text, font=font, fill=fill, stroke_width=sw, stroke_fill=stroke)
    return img


def decode_image(data_url: str) -> Image.Image:
    try:
        raw = base64.b64decode(data_url.split(",", 1)[1] if "," in data_url else data_url)
    except Exception:
        raise AppError("VALIDATION", "Ảnh thay thế không hợp lệ.")
    if len(raw) > 5 * 1024 * 1024:
        raise AppError("VALIDATION", "Ảnh thay thế tối đa 5 MB.")
    return imaging.load_bytes(raw).convert("RGBA")


def overlay_image_in_box(img: Image.Image, box_2d: list[int], overlay: Image.Image) -> Image.Image:
    base = img.convert("RGBA")
    w, h = base.size
    x0, y0, x1, y1 = ImageEditor.box_to_pixels(box_2d, w, h, pad=0)
    bw, bh = max(1, x1 - x0), max(1, y1 - y0)
    scale = min(bw / overlay.width, bh / overlay.height)
    ov = overlay.resize((max(1, int(overlay.width * scale)), max(1, int(overlay.height * scale))), Image.LANCZOS)
    base.alpha_composite(ov, (x0 + (bw - ov.width) // 2, y0 + (bh - ov.height) // 2))
    return base.convert("RGB")


def apply_edits(frame: Image.Image, edits: list[dict], editor: str) -> ApplyResult:
    warnings: list[str] = []
    # Vùng thay bằng ảnh: xóa trước, dán ảnh sau
    engine_regions = []
    for r in edits:
        if r["action"] == "replace" and r.get("replace_image"):
            engine_regions.append({**r, "action": "remove", "replace_text": None})
        else:
            engine_regions.append(r)

    order = ["gemini", "opencv"] if editor == "auto" else [editor]
    result = None
    for name in order:
        try:
            result = get_editor(name).edit(frame, engine_regions)
            break
        except AppError as ex:
            warnings.append(f"Engine '{name}' lỗi: {ex.message}" + (f" ({ex.hint})" if ex.hint else ""))
    if result is None:
        raise AppError("EDIT_FAILED", "Không chỉnh sửa được ảnh với các engine đã chọn.", 502, hint=" | ".join(warnings)[:400])
    if result.engine != order[0]:
        warnings.append("Đã dùng OpenCV làm phương án dự phòng (chất lượng thấp hơn trên nền phức tạp).")

    img = result.image
    for r in edits:
        if r["action"] == "replace" and r.get("replace_image"):
            img = overlay_image_in_box(img, r["box_2d"], decode_image(r["replace_image"]))
    return ApplyResult(image=img, engine=result.engine, note=result.note, warnings=warnings)
