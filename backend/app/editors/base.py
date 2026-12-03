from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass

from PIL import Image


@dataclass
class EditResult:
    image: Image.Image
    engine: str
    note: str = ""


class ImageEditor(ABC):
    """Giao diện chung cho mọi engine xóa logo (Gemini, OpenCV, LaMa, Stable Diffusion inpaint, ...)."""

    name: str = "base"

    @abstractmethod
    def edit(self, image: Image.Image, regions: list[dict]) -> EditResult:
        """regions: danh sách vùng đã được phép sửa, mỗi vùng có box_2d=[ymin,xmin,ymax,xmax] (0-1000)."""

    @staticmethod
    def box_to_pixels(box: list[int], w: int, h: int, pad: float = 0.015) -> tuple[int, int, int, int]:
        ymin, xmin, ymax, xmax = box
        px, py = int(pad * w), int(pad * h)
        return (max(0, int(xmin / 1000 * w) - px), max(0, int(ymin / 1000 * h) - py),
                min(w, int(xmax / 1000 * w) + px), min(h, int(ymax / 1000 * h) + py))
