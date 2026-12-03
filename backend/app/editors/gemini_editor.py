from __future__ import annotations

from PIL import Image

from ..services import gemini, imaging
from .base import EditResult, ImageEditor


class GeminiEditor(ImageEditor):
    """Chỉnh sửa bằng model sinh ảnh Gemini, sau đó CHỈ ghép lại vùng logo vào ảnh gốc.

    Ghép cục bộ (mask compositing) đảm bảo phần còn lại của ảnh giữ nguyên 100% pixel gốc,
    tránh việc model sinh ảnh vô tình thay đổi khuôn mặt, màu sắc, bố cục.
    """

    name = "gemini"

    def edit(self, image: Image.Image, regions: list[dict]) -> EditResult:
        w, h = image.size
        raw = gemini.edit_image(imaging.to_png_bytes(image), regions, w, h)
        generated = imaging.match_size(imaging.load_bytes(raw).convert("RGB"), image).convert("RGB")
        return EditResult(image=composite_regions(image.convert("RGB"), generated, regions), engine=self.name,
                          note="Gemini chỉnh sửa + ghép cục bộ vùng đã chọn")


def composite_regions(original: Image.Image, edited: Image.Image, regions: list[dict]) -> Image.Image:
    from PIL import ImageDraw, ImageFilter

    w, h = original.size
    mask = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(mask)
    for r in regions:
        d.rectangle(ImageEditor.box_to_pixels(r["box_2d"], w, h, pad=0.025), fill=255)
    feather = max(2, int(min(w, h) * 0.006))
    mask = mask.filter(ImageFilter.GaussianBlur(feather))
    return Image.composite(edited, original, mask)
