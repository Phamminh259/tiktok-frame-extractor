from __future__ import annotations

import numpy as np
from PIL import Image

from .. import errors as E
from ..errors import AppError
from .base import EditResult, ImageEditor


class OpenCVInpaintEditor(ImageEditor):
    """Inpainting cục bộ bằng OpenCV (Telea). Chạy offline, không tốn quota; phù hợp logo nhỏ trên nền đơn giản.
    Dùng làm phương án dự phòng khi Gemini không trả ảnh."""

    name = "opencv"

    def edit(self, image: Image.Image, regions: list[dict]) -> EditResult:
        try:
            import cv2
        except ImportError:
            raise AppError(E.IMAGE_PROCESS_FAILED, "Thiếu opencv-python-headless trên backend.", 500)
        rgb = np.array(image.convert("RGB"))
        h, w = rgb.shape[:2]
        mask = np.zeros((h, w), np.uint8)
        for r in regions:
            x0, y0, x1, y1 = self.box_to_pixels(r["box_2d"], w, h, pad=0.01)
            mask[y0:y1, x0:x1] = 255
        radius = max(3, int(min(w, h) * 0.01))
        out = cv2.inpaint(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR), mask, radius, cv2.INPAINT_TELEA)
        result = Image.fromarray(cv2.cvtColor(out, cv2.COLOR_BGR2RGB))
        # Thay chữ: vẽ chữ mới lên vùng đã xóa, màu lấy theo chữ gốc
        from ..editing import draw_text_in_box
        for r in regions:
            if r.get("action") == "replace" and r.get("replace_text"):
                result = draw_text_in_box(result, image, r["box_2d"], r["replace_text"])
        return EditResult(image=result, engine=self.name, note="OpenCV inpainting (offline)")
