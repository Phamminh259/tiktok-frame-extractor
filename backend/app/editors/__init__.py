"""Adapter chỉnh sửa ảnh. Thêm model inpainting mới: tạo class kế thừa ImageEditor rồi đăng ký vào EDITORS."""
from .base import EditResult, ImageEditor
from .gemini_editor import GeminiEditor
from .opencv_editor import OpenCVInpaintEditor

EDITORS: dict[str, type[ImageEditor]] = {
    "gemini": GeminiEditor,
    "opencv": OpenCVInpaintEditor,
}


def get_editor(name: str) -> ImageEditor:
    return EDITORS.get(name, GeminiEditor)()


__all__ = ["EDITORS", "EditResult", "ImageEditor", "get_editor"]
