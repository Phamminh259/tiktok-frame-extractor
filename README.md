# TikTok Frame Extractor & Gemini Image Editor

Ứng dụng web chạy cục bộ trên Windows: nhập link TikTok → trích xuất frame tại giây thứ 3 (tùy chỉnh) → Gemini nhận diện **chữ, logo kênh, vật thể** → bạn chọn **Giữ / Xóa / Thay thế** cho từng vùng → so sánh Before/After → lưu ảnh thẳng vào thư mục bạn chọn (ví dụ `D:\TikTok Images`).

## Kiến trúc

```
Trình duyệt (Chrome/Edge)                Next.js :3000                  FastAPI :8000
┌──────────────────────────┐   /api/*   ┌──────────────┐   proxy   ┌─────────────────────────────┐
│ UI + File System Access  │ ─────────► │  rewrites    │ ────────► │ yt-dlp  → URL luồng video     │
│ IndexedDB (lịch sử+ảnh)  │            └──────────────┘           │ FFmpeg  → 1 frame (HTTP range)│
└──────────────────────────┘                                       │ Gemini  → phân tích + sửa ảnh │
         │ ghi file trực tiếp                                      │ OpenCV  → inpainting dự phòng │
         ▼                                                         │ File tạm tự xóa sau 30 phút  │
   D:\TikTok Images\tiktok_20261203_001.jpg                        └─────────────────────────────┘
```

- **Không tải video về máy**: yt-dlp chỉ lấy metadata + URL luồng; FFmpeg seek bằng HTTP range và chỉ đọc đoạn dữ liệu quanh giây cần lấy. Không có file video nào được ghi ra đĩa.
- **API Key an toàn**: key nằm trong `backend/.env` hoặc `backend/data/settings.json`; frontend chỉ thấy bản che `AIza••••xyz1`. Gemini được gọi từ backend.
- **Bạn quyết định từng vùng**: Gemini liệt kê chữ, logo, vật thể; mỗi vùng chọn Giữ / Xóa / Thay thế (bằng chữ mới hoặc ảnh logo mới), có thể vẽ thêm vùng thủ công. Cần tick xác nhận có quyền chỉnh sửa nội dung (backend kiểm tra). Riêng nhãn công bố AI luôn được giữ nguyên.
- **Ghép cục bộ**: ảnh Gemini trả về chỉ được ghép vào các vùng đã chọn (mask có làm mềm viền) → khuôn mặt, trang phục, màu sắc, bố cục ở phần còn lại giữ nguyên 100% pixel gốc.

## Yêu cầu

| Thành phần | Phiên bản | Cài trên Windows 11 |
|---|---|---|
| Python | 3.10 – 3.12 | `winget install Python.Python.3.12` |
| Node.js | 18.18+ (khuyên dùng 20/22 LTS) | `winget install OpenJS.NodeJS.LTS` |
| FFmpeg | 6+ | `winget install Gyan.FFmpeg` |
| Trình duyệt | Chrome hoặc Edge (để lưu vào thư mục) | có sẵn |
| Gemini API Key | — | https://aistudio.google.com/apikey |

> Sau khi cài bằng winget, **đóng hẳn và mở lại VS Code** để PATH được cập nhật. Kiểm tra: `python --version`, `node -v`, `ffmpeg -version`.

## Chạy trong VS Code (Windows 11)

1. Giải nén dự án, ví dụ vào `D:\Projects\tiktok-frame-extractor`.
2. VS Code → **File › Open Folder…** → chọn thư mục đó. Cài các extension được gợi ý (Python, Tailwind…).
3. Mở terminal: **Terminal › New Terminal** (PowerShell) và chạy cài đặt lần đầu:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
   ```
   Hoặc: **Terminal › Run Task… › Setup: cài đặt lần đầu**.
4. (Tùy chọn) mở `backend\.env`, điền `GEMINI_API_KEY=...`. Có thể bỏ qua và nhập key trong trang Cài đặt.
5. Chạy ứng dụng: **Terminal › Run Task… › Chạy toàn bộ ứng dụng** (2 terminal backend + frontend). Hoặc **Run and Debug (Ctrl+Shift+D) › "Chạy toàn bộ (Backend + Frontend)"** để debug có breakpoint.
6. Mở **http://localhost:3000** bằng Chrome hoặc Edge.

### Chạy thủ công (nếu không dùng task)

```powershell
# Terminal 1 – backend
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1          # nếu bị chặn: Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

# Terminal 2 – frontend
cd frontend
npm install
copy .env.example .env.local
npm run dev
```

Tài liệu API tự động: http://127.0.0.1:8000/docs

## Sử dụng

1. **Cài đặt** (bánh răng góc phải): dán API Key → *Kiểm tra API Key* → *Lưu cài đặt*. Chọn model, timeout, giới hạn số lần gọi.
2. Dán link TikTok (`https://www.tiktok.com/@user/video/...` hoặc `https://vm.tiktok.com/...`) → **Phân tích video**.
3. Cấu hình: thời điểm (mặc định 3 giây), định dạng JPG/PNG/WebP, chất lượng, chế độ Gemini.
4. (Tùy chọn) mô tả logo/chữ cần chú ý, tải ảnh logo mẫu, tick **Tôi xác nhận có quyền chỉnh sửa nội dung video này**. Bật *Tự động xóa logo kênh khớp mô tả* nếu muốn bỏ qua bước duyệt.
5. **Duyệt & chỉnh sửa vùng** (hiện sau khi phân tích):
   - Danh sách vùng chia nhóm *Chữ / Logo / Vật thể*, kèm nguyên văn chữ Gemini đọc được. Bấm ô trên ảnh để chọn vùng tương ứng.
   - Mỗi vùng: **Giữ**, **Xóa** (phục hồi nền), **Thay thế** → nhập chữ mới (Gemini vẽ theo kiểu chữ gốc) hoặc chọn ảnh/logo mới (dán vừa khít vùng, giữ tỷ lệ; PNG nền trong suốt đẹp nhất).
   - **Vẽ vùng**: kéo chuột trên ảnh để khoanh vùng Gemini bỏ sót.
   - Nút nhanh: *Xóa tất cả chữ*, *Xóa logo kênh*, *Giữ tất cả*.
   - Chọn engine (Tự động / Gemini / OpenCV) → **Áp dụng**. Có thể đổi lựa chọn và áp dụng lại nhiều lần; mỗi lần đều sửa từ ảnh gốc.
   - Xem kết quả ở tab *So sánh Before/After*, *Phóng to*, *Tải ảnh*, độ phân giải / dung lượng / định dạng.
6. **Chọn thư mục lưu** → chọn `D:\TikTok Images` → **Lưu ảnh** hoặc **Lưu tất cả**. Tên file tự động: `tiktok_20261203_001.jpg`, `tiktok_20261203_002_edited.jpg` (số thứ tự tiếp nối theo file đã có trong thư mục).
7. **Lịch sử**: lưu trong trình duyệt (kể cả ảnh), mở lại / lưu lại / xóa được, kể cả sau khi backend đã dọn file tạm.

### Lưu ý về lưu thư mục
- Dùng File System Access API (Chrome/Edge). Trình duyệt **chỉ hiển thị tên thư mục**, không cho web biết đường dẫn đầy đủ `D:\...` — đây là giới hạn bảo mật của trình duyệt, không phải lỗi.
- Thư mục được ghi nhớ; lần đầu lưu sau khi mở lại trình duyệt, Chrome sẽ hỏi lại quyền.
- Không chọn được thư mục gốc ổ đĩa (`C:\`), `Windows`, `Program Files`… → hãy tạo thư mục con.
- Firefox/trình duyệt không hỗ trợ: tự chuyển sang hộp thoại “Lưu thành” hoặc tải xuống thông thường (không giả lập ghi ổ cứng).

## Xử lý sự cố

| Thông báo | Cách khắc phục |
|---|---|
| Backend chưa chạy | Chạy task Backend; kiểm tra http://127.0.0.1:8000/api/health |
| Không tìm thấy FFmpeg | `winget install Gyan.FFmpeg`, mở lại VS Code, hoặc đặt `FFMPEG_PATH=C:\ffmpeg\bin\ffmpeg.exe` trong `backend\.env` |
| TikTok từ chối truy cập luồng video (403) | Từ v1.0.1 ứng dụng tự thử lại qua phiên yt-dlp (cùng cookie, giả lập Chrome). Nếu vẫn lỗi: Run Task › *Cập nhật yt-dlp*, khởi động lại backend; tắt VPN/proxy |
| TikTok có thể đã thay đổi cơ chế truy xuất | Run Task › *Cập nhật yt-dlp*, thử lại |
| Video riêng tư / đã bị xóa | Không thể truy cập — dùng video công khai |
| Video ngắn hơn thời điểm chọn | Nhấn nút “Dùng giây X và thử lại” được gợi ý |
| Gemini hết quota / 429 | Chờ, giảm tần suất, hoặc nâng gói tại AI Studio |
| Gemini không trả về ảnh | Đổi model chỉnh sửa (vd. `gemini-2.5-flash-image`), hoặc chọn engine OpenCV |
| Mất quyền ghi thư mục | Nhấn “Đổi thư mục” và chọn lại |

## Cấu trúc mã nguồn

```
backend/
  app/main.py            FastAPI: routes, validate, xử lý lỗi toàn cục
  app/jobs.py            Pipeline 6 bước, job in-memory, dọn file tạm
  app/policy.py          Chính sách chỉ xóa logo người dùng sở hữu
  app/settings_store.py  API key/model/timeout/giới hạn gọi (lưu ở backend)
  app/services/          tiktok.py (yt-dlp) · ffmpeg.py · gemini.py · imaging.py
  app/editors/           Adapter: base.py · gemini_editor.py · opencv_editor.py
frontend/
  src/app/               page.tsx (trang chính) · settings/page.tsx
  src/components/        header, config-panel, progress-steps, result-view, compare-slider, history-list, save-folder-bar, ui/*
  src/lib/               api.ts · fs-save.ts (File System Access) · idb.ts · utils.ts
  src/hooks/             use-save-folder.ts
scripts/                 setup.ps1 · start.ps1
.vscode/                 tasks, launch (debug), settings, extensions
```

### Thêm model inpainting chuyên dụng (LaMa, SD-Inpaint, Replicate…)
1. Tạo `backend/app/editors/my_editor.py`, kế thừa `ImageEditor`, cài đặt `edit(image, regions) -> EditResult` (dùng `self.box_to_pixels` để tạo mask).
2. Đăng ký trong `backend/app/editors/__init__.py`: `EDITORS["lama"] = MyEditor`.
3. Thêm `"lama"` vào `Literal` của trường `editor` trong `main.py` và vào select ở `config-panel.tsx`.

## Trách nhiệm sử dụng
Chỉ dùng với nội dung bạn có quyền. Công cụ được thiết kế để không xóa nhãn công bố AI, dấu nhận diện nguồn gốc, ghi công tác giả hoặc logo bên thứ ba. Tuân thủ Điều khoản dịch vụ của TikTok và Google.
