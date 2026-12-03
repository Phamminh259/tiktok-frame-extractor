"""Gemini REST client (generateContent). API key chỉ nằm ở backend, gửi qua header x-goog-api-key."""
from __future__ import annotations

import base64
import json
from typing import Any

import httpx

from .. import errors as E
from ..errors import AppError
from ..settings_store import rate_limiter, settings_store

API_BASE = "https://generativelanguage.googleapis.com/v1beta"

# Các loại vùng Gemini nhận diện. Người dùng tự chọn Giữ / Xóa / Thay thế cho từng vùng.
REGION_TYPES = ["channel_logo", "text", "object", "platform_watermark", "attribution", "third_party_logo", "ai_disclosure", "other"]
# Nhãn công bố AI / dấu nguồn gốc nội dung luôn được giữ nguyên.
LOCKED_TYPES = {"ai_disclosure"}

ANALYSIS_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "scene_summary": {"type": "STRING"},
        "main_subject": {"type": "STRING"},
        "regions": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "label": {"type": "STRING"},
                    "type": {"type": "STRING", "enum": REGION_TYPES},
                    "text_content": {"type": "STRING"},
                    "box_2d": {"type": "ARRAY", "items": {"type": "INTEGER"}},
                    "matches_user_logo": {"type": "BOOLEAN"},
                    "is_overlay": {"type": "BOOLEAN"},
                    "confidence": {"type": "NUMBER"},
                    "reason": {"type": "STRING"},
                },
                "required": ["label", "type", "box_2d", "matches_user_logo", "is_overlay", "confidence"],
            },
        },
        "quality": {
            "type": "OBJECT",
            "properties": {
                "score": {"type": "INTEGER"},
                "sharpness": {"type": "STRING"},
                "exposure": {"type": "STRING"},
                "issues": {"type": "ARRAY", "items": {"type": "STRING"}},
            },
            "required": ["score", "issues"],
        },
        "recommendation": {"type": "STRING"},
    },
    "required": ["scene_summary", "regions", "quality", "recommendation"],
}


def _key() -> str:
    key, _ = settings_store.effective_key()
    if not key:
        raise AppError(E.GEMINI_NO_KEY, "Chưa cấu hình Gemini API Key.", 400, hint="Mở Cài đặt (biểu tượng bánh răng) để nhập API Key.")
    return key


def _raise_for_response(r: httpx.Response) -> None:
    if r.status_code < 400:
        return
    try:
        err = r.json().get("error", {})
    except Exception:
        err = {}
    msg = str(err.get("message", r.text[:300]))
    status = str(err.get("status", ""))
    low = msg.lower()
    if r.status_code in (401, 403) or "api key not valid" in low or status in ("UNAUTHENTICATED", "PERMISSION_DENIED"):
        raise AppError(E.GEMINI_INVALID_KEY, "Gemini API Key không hợp lệ hoặc không có quyền.", 401, hint=msg)
    if r.status_code == 429 or status == "RESOURCE_EXHAUSTED":
        raise AppError(E.GEMINI_QUOTA, "Gemini API đã hết quota hoặc gọi quá nhanh.", 429,
                       hint="Chờ vài phút, kiểm tra hạn mức tại aistudio.google.com hoặc nâng gói. Chi tiết: " + msg[:200])
    if r.status_code == 404:
        raise AppError(E.GEMINI_ERROR, "Model Gemini đã chọn không tồn tại hoặc không khả dụng với key này.", 400,
                       hint="Chọn model khác trong Cài đặt. Chi tiết: " + msg[:200])
    raise AppError(E.GEMINI_ERROR, f"Gemini API báo lỗi ({r.status_code}).", 502, hint=msg[:300])


def _post(model: str, body: dict, count: bool = True, key: str | None = None, timeout: int | None = None) -> dict:
    if count:
        rate_limiter.acquire()
    t = timeout or settings_store.settings.timeout_seconds
    try:
        with httpx.Client(timeout=httpx.Timeout(t, connect=15)) as c:
            r = c.post(f"{API_BASE}/models/{model}:generateContent", json=body,
                       headers={"x-goog-api-key": key or _key(), "Content-Type": "application/json"})
    except httpx.TimeoutException:
        raise AppError(E.GEMINI_TIMEOUT, f"Gemini không phản hồi sau {t} giây.", 504, hint="Tăng timeout trong Cài đặt hoặc thử lại.")
    except httpx.HTTPError as ex:
        raise AppError(E.NETWORK_ERROR, "Không kết nối được tới Gemini API. Kiểm tra mạng.", 503, hint=str(ex))
    _raise_for_response(r)
    return r.json()


def _parts(resp: dict) -> list[dict]:
    cands = resp.get("candidates") or []
    if not cands:
        fb = resp.get("promptFeedback", {})
        raise AppError(E.GEMINI_NO_IMAGE, "Gemini không trả về kết quả.", 502,
                       hint=f"Lý do: {fb.get('blockReason', 'không rõ')}")
    return (cands[0].get("content") or {}).get("parts") or []


def test_key(key: str | None = None) -> dict:
    """Gọi thử 1 request rất nhỏ để kiểm tra key + model phân tích."""
    model = settings_store.settings.analysis_model
    resp = _post(model, {"contents": [{"parts": [{"text": "Reply with: OK"}]}],
                         "generationConfig": {"maxOutputTokens": 5}}, count=False, key=key, timeout=30)
    return {"ok": True, "model": model, "model_version": resp.get("modelVersion", model)}


def analyze(png: bytes, logo_hint: str, owned_logo_png: bytes | None) -> dict:
    prompt = f"""Bạn là chuyên gia phân tích ảnh. Ảnh đầu tiên là một frame trích từ video TikTok.
{"Ảnh thứ hai là LOGO KÊNH của người dùng (ảnh mẫu tham chiếu)." if owned_logo_png else ""}
Người dùng mô tả nội dung cần chú ý: "{logo_hint or 'không có mô tả'}".

Nhiệm vụ: nhận diện các vùng để người dùng chọn Giữ / Xóa / Thay thế.
1. Liệt kê:
   - Mọi CHỮ hiển thị trên ảnh (chữ chèn, phụ đề, tên kênh, @username, chữ trên vật thể). Mỗi khối chữ liền nhau là 1 vùng.
   - Mọi LOGO (logo kênh, watermark, logo thương hiệu).
   - Tối đa 10 VẬT THỂ đáng chú ý (người, sản phẩm, đồ vật, sticker, emoji...).
2. Với mỗi vùng: box_2d = [ymin, xmin, ymax, xmax] chuẩn hóa 0-1000, bao sát vùng; type thuộc: {", ".join(REGION_TYPES)}.
   - channel_logo: logo/tên kênh của người sáng tạo chèn lên video.
   - text: khối chữ thông thường (phụ đề, tiêu đề, chữ chèn). Ghi nguyên văn vào text_content.
   - object: vật thể/sticker/emoji/người.
   - platform_watermark: watermark nền tảng (TikTok, CapCut...).
   - attribution: credit/ghi công, "nguồn: ...".
   - third_party_logo: logo thương hiệu khác.
   - ai_disclosure: nhãn "AI-generated", "Tạo bởi AI", dấu nhận diện nguồn gốc nội dung.
   - is_overlay=true nếu được chèn đồ họa lên video; false nếu nằm tự nhiên trong cảnh.
   - text_content: nguyên văn chữ nếu vùng có chữ, ngược lại để trống.
3. matches_user_logo=true khi vùng khớp mô tả/ảnh mẫu của người dùng.
4. Đánh giá chất lượng ảnh (score 0-100, độ nét, phơi sáng, vấn đề).
5. recommendation: gợi ý ngắn gọn bằng tiếng Việt.
label và các mô tả viết bằng tiếng Việt."""
    parts: list[dict] = [{"text": prompt}, {"inlineData": {"mimeType": "image/png", "data": base64.b64encode(png).decode()}}]
    if owned_logo_png:
        parts.append({"inlineData": {"mimeType": "image/png", "data": base64.b64encode(owned_logo_png).decode()}})
    body = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {"responseMimeType": "application/json", "responseSchema": ANALYSIS_SCHEMA, "temperature": 0.1},
    }
    resp = _post(settings_store.settings.analysis_model, body)
    text = "".join(p.get("text", "") for p in _parts(resp))
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        raise AppError(E.GEMINI_ERROR, "Gemini trả về kết quả phân tích không đúng định dạng.", 502, hint=text[:200])
    # Chuẩn hóa box
    clean = []
    for reg in data.get("regions", []):
        b = reg.get("box_2d") or []
        if len(b) != 4:
            continue
        ymin, xmin, ymax, xmax = [max(0, min(1000, int(v))) for v in b]
        if ymax <= ymin or xmax <= xmin:
            continue
        reg["box_2d"] = [ymin, xmin, ymax, xmax]
        clean.append(reg)
    data["regions"] = clean
    return data


def _area(r: dict) -> str:
    b = r["box_2d"]
    return f"x={b[1]/10:.0f}%–{b[3]/10:.0f}%, y={b[0]/10:.0f}%–{b[2]/10:.0f}%"


def edit_image(png: bytes, regions: list[dict], width: int, height: int) -> bytes:
    """Chỉnh sửa theo lựa chọn của người dùng. regions[i].action: remove | replace (kèm replace_text)."""
    lines = []
    for i, r in enumerate(regions, 1):
        what = r.get("label") or "the marked element"
        if r.get("text_content"):
            what += f' (text: "{r["text_content"]}")'
        if r.get("action") == "replace" and r.get("replace_text"):
            lines.append(f'{i}. In area {_area(r)}: REPLACE {what} with the text "{r["replace_text"]}". '
                         "Match the original font style, weight, color, outline/shadow, size and alignment so it looks native.")
        else:
            lines.append(f"{i}. In area {_area(r)}: REMOVE {what} completely and reconstruct the background behind it naturally.")
    prompt = f"""Edit this image. Apply ONLY these changes:
{chr(10).join(lines)}

Strict rules:
- Change nothing outside the listed areas: same main subject, same face (no distortion), same clothing, same background,
  same lighting and overall colors, same composition and framing.
- Do NOT add any other objects, text or effects.
- Output the full image at the same aspect ratio ({width}x{height}), photorealistic, no blur or smearing."""
    body = {
        "contents": [{"role": "user", "parts": [
            {"text": prompt},
            {"inlineData": {"mimeType": "image/png", "data": base64.b64encode(png).decode()}},
        ]}],
        "generationConfig": {"responseModalities": ["TEXT", "IMAGE"], "temperature": 0.2},
    }
    resp = _post(settings_store.settings.edit_model, body)
    for p in _parts(resp):
        inline = p.get("inlineData") or p.get("inline_data")
        if inline and inline.get("data"):
            return base64.b64decode(inline["data"])
    text = " ".join(p.get("text", "") for p in _parts(resp))[:200]
    raise AppError(E.GEMINI_NO_IMAGE, "Gemini không trả về ảnh đã chỉnh sửa.", 502,
                   hint=("Model có thể không hỗ trợ chỉnh sửa ảnh. " + text).strip())
