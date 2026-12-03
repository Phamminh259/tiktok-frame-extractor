"""Gợi ý hành động cho từng vùng + kiểm tra lựa chọn của người dùng (thực thi ở backend)."""
from __future__ import annotations

from . import errors as E
from .errors import AppError
from .services.gemini import LOCKED_TYPES

ACTIONS = {"keep", "remove", "replace"}
LOCKED_REASON = "Nhãn công bố AI / dấu nguồn gốc nội dung luôn được giữ nguyên."
MAX_EDIT_REGIONS = 20


def annotate(regions: list[dict]) -> list[dict]:
    """Gán id, hành động gợi ý và cờ khóa. Người dùng sẽ quyết định ở bước duyệt."""
    out = []
    for i, r in enumerate(regions):
        t = r.get("type", "other")
        d = {**r, "id": f"r{i + 1}", "locked": t in LOCKED_TYPES}
        if d["locked"]:
            d["suggested_action"], d["note"] = "keep", LOCKED_REASON
        elif t == "channel_logo" and r.get("matches_user_logo"):
            d["suggested_action"], d["note"] = "remove", "Khớp logo kênh bạn mô tả – gợi ý xóa."
        else:
            d["suggested_action"], d["note"] = "keep", ""
        out.append(d)
    return out


def validate_actions(regions: list[dict], analysis: dict | None, rights_confirmed: bool) -> tuple[list[dict], list[str]]:
    """Trả (các vùng cần sửa, cảnh báo). Vùng bị khóa luôn bị chuyển về 'keep'."""
    if not rights_confirmed:
        raise AppError("RIGHTS_REQUIRED", "Vui lòng xác nhận bạn có quyền chỉnh sửa nội dung này.", 400)
    locked_ids = {r["id"] for r in (analysis or {}).get("regions", []) if r.get("locked")}
    edits, warnings = [], []
    for r in regions:
        action = r.get("action", "keep")
        if action not in ACTIONS:
            raise AppError("VALIDATION", f"Hành động không hợp lệ: {action}")
        if action == "keep":
            continue
        if r.get("locked") or r.get("id") in locked_ids or r.get("type") in LOCKED_TYPES:
            warnings.append(f"Bỏ qua “{r.get('label', r.get('id'))}”: {LOCKED_REASON}")
            continue
        b = r.get("box_2d") or []
        if len(b) != 4 or not all(isinstance(v, (int, float)) for v in b):
            raise AppError("VALIDATION", f"Vùng “{r.get('label')}” có tọa độ không hợp lệ.")
        ymin, xmin, ymax, xmax = [max(0, min(1000, int(v))) for v in b]
        if ymax - ymin < 3 or xmax - xmin < 3:
            raise AppError("VALIDATION", f"Vùng “{r.get('label')}” quá nhỏ.")
        if action == "replace" and not (r.get("replace_text") or "").strip() and not r.get("replace_image"):
            raise AppError("VALIDATION", f"Vùng “{r.get('label')}”: hãy nhập chữ thay thế hoặc chọn ảnh thay thế.")
        edits.append({**r, "box_2d": [ymin, xmin, ymax, xmax]})
    if not edits:
        raise AppError("NOTHING_TO_EDIT", "Bạn chưa chọn Xóa hoặc Thay thế cho vùng nào.", 400)
    if len(edits) > MAX_EDIT_REGIONS:
        raise AppError("VALIDATION", f"Tối đa {MAX_EDIT_REGIONS} vùng mỗi lần chỉnh sửa.")
    return edits, warnings
