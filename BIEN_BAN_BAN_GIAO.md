# BIÊN BẢN BÀN GIAO CÔNG VIỆC

**Dự án:** TikTok Frame Extractor & Gemini Image Editor
**Ngày bàn giao:** 03/12/2026
**Bên bàn giao:** Claude (vai trò Senior Full-stack Developer / Software Architect / AI Engineer)
**Bên nhận:** Chủ dự án (người dùng Windows 11 + VS Code)
**Phiên bản:** 1.1.1 (cập nhật 03/12/2026 15:50 – sửa lỗi không bấm được nút Xóa/Thay thế)

---

## 0. Nhật ký thay đổi

### v1.1.1 – Sửa lỗi không bấm được Xóa / Thay thế và các nút sửa ảnh
- **Triệu chứng:** cảnh báo React `Encountered two children with the same key` (mã phiên), các nút trong bảng duyệt và khung kết quả không phản hồi.
- **Nguyên nhân:** `ReviewPanel` và `ResultView` là hai phần tử cùng cấp nhưng đều dùng `key={job.id}` → React nhầm hai khung, cập nhật trạng thái không hiển thị.
- **Đã sửa:** key riêng `review-<id>` / `result-<id>` (`app/page.tsx`); đảm bảo id vùng luôn duy nhất, id vùng vẽ tay thêm hậu tố ngẫu nhiên (`review-panel.tsx`); key lịch sử duy nhất và gộp lịch sử tải từ IndexedDB không trùng (`history-list.tsx`, `page.tsx`).
- **Bên nhận cần làm:** chép đè `frontend\src`, tải lại trang (Ctrl+F5).


### v1.1.0 – Nhận diện chữ/logo/vật thể, chọn Giữ / Xóa / Thay thế
- **Yêu cầu:** cho phép nhận diện vật thể, chữ hoặc logo kênh; cho phép giữ, xóa, thay thế (người dùng đã có quyền sửa nội dung).
- **Backend:**
  1. Gemini phân tích thêm loại `text` (kèm nguyên văn `text_content`) và `object`; mỗi vùng có `id`, `suggested_action`, `locked` (`policy.annotate`).
  2. Pipeline dừng ở trạng thái `review` sau khi phân tích; frame gốc được giữ tới khi hết TTL để chỉnh sửa nhiều lần.
  3. API mới `POST /api/jobs/{id}/edit` nhận danh sách vùng + hành động (`keep|remove|replace`, `replace_text`, `replace_image`), engine, `rights_confirmed` (bắt buộc).
  4. `editing.apply_edits`: Gemini xóa/thay chữ theo từng vùng → ghép cục bộ; thay bằng ảnh = xóa rồi dán ảnh vừa khít vùng; dự phòng OpenCV (xóa + vẽ chữ bằng Pillow, màu ước lượng từ chữ gốc).
  5. Tùy chọn `auto_apply` tự áp dụng gợi ý (xóa logo kênh khớp mô tả); lỗi thì chuyển về bước duyệt, không mất ảnh gốc.
  6. Ràng buộc giữ lại: nhãn công bố AI / dấu nguồn gốc nội dung bị khóa ở chế độ Giữ (frontend khóa nút, backend bỏ qua kèm cảnh báo). Các loại khác (watermark, ghi công, logo thương hiệu) do người dùng quyết định.
- **Frontend:** thành phần mới `review-panel.tsx` (lọc theo nhóm, chọn hành động, thay chữ/ảnh, vẽ vùng thủ công, thao tác hàng loạt, xác nhận quyền, chọn engine); trang chính hỗ trợ trạng thái duyệt/chỉnh sửa lại; mở lịch sử sẽ cho sửa tiếp nếu phiên trên máy chủ còn hạn.
- **Đã kiểm thử offline:** gợi ý/khóa vùng, kiểm tra xác nhận quyền, xóa + thay chữ + dán logo + vùng vẽ tay bằng OpenCV, vòng đời job chỉnh sửa (chỉnh lại nhiều lần, báo lỗi khi không chọn vùng), cú pháp TS/TSX. Chưa thử với Gemini/TikTok thật.


### v1.0.1 – Sửa lỗi “TikTok từ chối truy cập luồng video (403)”
- **Nguyên nhân:** link video TikTok chỉ dùng được với cookie (`tt_chain_token`) và phiên kết nối mà yt-dlp tạo lúc lấy thông tin. FFmpeg mở link bằng kết nối riêng nên bị chặn. Ngoài ra, header Cookie cũ gửi kèm cả thuộc tính `Domain/Path/Expires`, không hợp lệ.
- **Đã sửa:**
  1. Header Cookie lấy từ cookie jar của phiên yt-dlp; dự phòng thì lọc bỏ thuộc tính (`tiktok.build_headers`).
  2. Phiên yt-dlp được giữ mở đến hết bước trích frame.
  3. Khi FFmpeg bị 403/mất kết nối: tải luồng **vào bộ nhớ** qua network stack của yt-dlp (giả lập Chrome nếu có `curl_cffi`), thử lần lượt tối đa 4 format/CDN (`tiktok.fetch_video_bytes`).
  4. Trích frame qua stdin pipe; chỉ khi MP4 đặt `moov` ở cuối mới ghi file tạm và **xóa ngay** (`ffmpeg.extract_frame_from_bytes`).
  5. Thêm mã lỗi `STREAM_FORBIDDEN`, hướng dẫn cụ thể khi vẫn bị chặn.
  6. `requirements.txt`: `yt-dlp[default,curl-cffi]`.
- **Đã kiểm thử:** trích frame từ bộ nhớ với MP4 faststart và MP4 moov-cuối (file tạm được xóa), lọc cookie. Chưa thử với TikTok thật do môi trường build không có mạng.
- **Bên nhận cần làm:** `cd backend` → `.\.venv\Scripts\python.exe -m pip install -r requirements.txt` → khởi động lại backend.

## 1. Phạm vi đã hoàn thành

| # | Hạng mục theo yêu cầu | Trạng thái | Vị trí mã nguồn |
|---|---|---|---|
| 1 | Next.js 15 + TypeScript + Tailwind + UI kiểu shadcn + Lucide | ✅ Xong | `frontend/` |
| 2 | Backend FastAPI + FFmpeg + yt-dlp + Gemini REST | ✅ Xong | `backend/app/` |
| 3 | Kiểm tra URL TikTok (link đầy đủ, vm./vt. rút gọn, chặn photo slideshow) | ✅ Xong (2 lớp: frontend + backend) | `services/tiktok.py`, `lib/utils.ts` |
| 4 | Truy xuất video không tải về máy, không lưu video | ✅ yt-dlp `skip_download` + FFmpeg đọc luồng HTTP range | `services/tiktok.py`, `services/ffmpeg.py` |
| 5 | Xác định thời lượng (yt-dlp, dự phòng ffprobe) | ✅ Xong | `jobs.py` |
| 6 | Trích frame giây 3 mặc định, tùy chỉnh 0–600s, video ngắn → báo lỗi + gợi ý thời điểm hợp lệ (nút thử lại 1 chạm) | ✅ Xong | `jobs.py`, `page.tsx` |
| 7 | Frame chất lượng cao, giữ tỷ lệ (chuẩn hóa SAR), nhận diện 9:16 / 16:9 / 1:1 | ✅ Xong | `services/ffmpeg.py` |
| 8 | Gemini phân tích: logo kênh, vị trí (box), phân biệt overlay vs nội dung thật, chất lượng ảnh, đề xuất | ✅ JSON schema bắt buộc | `services/gemini.py` |
| 9 | Chính sách: chỉ xóa logo người dùng sở hữu; giữ nhãn AI, dấu nguồn gốc, ghi công, logo bên thứ ba | ✅ Thực thi ở backend | `policy.py` |
| 10 | Chỉnh sửa ảnh bằng Gemini image model + ghép cục bộ để giữ nguyên phần còn lại | ✅ Xong | `editors/gemini_editor.py` |
| 11 | Adapter cho mô hình inpainting khác + engine OpenCV dự phòng offline | ✅ Xong | `editors/` |
| 12 | Kết quả: ảnh gốc, ảnh xử lý, Before/After slider, phóng to, tải ảnh, độ phân giải, dung lượng, định dạng | ✅ Xong | `result-view.tsx`, `compare-slider.tsx` |
| 13 | Chọn thư mục lưu (File System Access API), hiển thị thư mục, Lưu ảnh, Lưu tất cả, đặt tên `tiktok_YYYYMMDD_NNN` | ✅ Xong, nhớ thư mục qua IndexedDB | `lib/fs-save.ts`, `use-save-folder.ts` |
| 14 | Dự phòng khi không hỗ trợ: hộp thoại Lưu thành / tải xuống thường, không giả lập | ✅ Xong | `lib/fs-save.ts` |
| 15 | UI tối, tím/xanh, card bo góc, animation nhẹ, responsive | ✅ Xong | `globals.css`, `components/` |
| 16 | Tiến trình 6 bước thời gian thực (polling) | ✅ Xong | `progress-steps.tsx`, `jobs.py` |
| 17 | Lịch sử: URL, thumbnail, thời gian xử lý, trạng thái, mở ảnh, lưu lại, lưu tất cả, xóa | ✅ IndexedDB (lưu cả ảnh) | `history-list.tsx` |
| 18 | Settings: nhập/kiểm tra key, chọn model, kiểm tra kết nối, hiển thị lỗi, timeout, giới hạn gọi/phút/ngày | ✅ Xong | `settings/page.tsx`, `settings_store.py` |
| 19 | Bảo vệ API key (không hardcode, không xuống frontend, proxy backend) + `.env.example` | ✅ Xong | `backend/.env.example`, `next.config.mjs` |
| 20 | 13 tình huống lỗi, thông báo tiếng Việt, không crash | ✅ Xem mục 3 | `errors.py` và các service |
| 21 | Dọn file tạm tự động (TTL 30 phút, kể cả thư mục mồ côi sau restart) | ✅ Xong | `jobs.py::cleanup_loop` |
| 22 | README + hướng dẫn Windows/VS Code (tasks, debug, script PowerShell) | ✅ Xong | `README.md`, `.vscode/`, `scripts/` |

## 2. Kết quả kiểm thử đã thực hiện (trong môi trường build)

| Kiểm thử | Kết quả |
|---|---|
| Biên dịch toàn bộ Python backend (`py_compile`) | ✅ Đạt |
| FFmpeg trích frame giây 3 từ video 720×1280 (9:16) → PNG đúng kích thước | ✅ Đạt |
| Trích frame vượt thời lượng → lỗi `FRAME_NOT_FOUND` tiếng Việt | ✅ Đạt |
| Chuyển đổi WebP/JPG/PNG + đọc metadata | ✅ Đạt |
| Policy: logo kênh khớp → "Xóa"; nhãn AI → "Giữ" | ✅ Đạt |
| OpenCV inpainting + ghép mask cục bộ, giữ kích thước gốc | ✅ Đạt |
| Validate URL (link đầy đủ, rút gọn, domain lạ) | ✅ Đạt |
| Kiểm tra cú pháp toàn bộ file TS/TSX | ✅ Đạt (0 lỗi) |

**Chưa kiểm thử được** (môi trường build không có mạng ra ngoài và không cài được package):
- Gọi thật TikTok qua yt-dlp và Gemini API.
- `npm install` / `next build` / type-check đầy đủ có thư viện; FastAPI chạy thật end-to-end.
- Thao tác File System Access API trên Chrome/Edge Windows.

➡ Bên nhận cần chạy **Checklist nghiệm thu (mục 5)** trên máy Windows.

## 3. Ma trận xử lý lỗi

| Tình huống | Mã lỗi | Nơi xử lý |
|---|---|---|
| Link TikTok không hợp lệ | `INVALID_URL` | frontend + `tiktok.validate_url` |
| Video bị xóa | `VIDEO_DELETED` | `tiktok._map_ytdlp_error` |
| Video riêng tư | `VIDEO_PRIVATE` | như trên |
| Không truy xuất được video | `VIDEO_FETCH_FAILED` | như trên |
| TikTok đổi cơ chế | `EXTRACTOR_CHANGED` (gợi ý `pip install -U yt-dlp`) | `tiktok.py` |
| TikTok chặn luồng 403 | `STREAM_FORBIDDEN` → tự thử lại qua phiên yt-dlp, nhiều CDN | `jobs.py`, `tiktok.fetch_video_bytes` |
| Không có frame tại thời điểm | `TIMESTAMP_OUT_OF_RANGE` (kèm `suggested_timestamp`) / `FRAME_NOT_FOUND` | `jobs.py`, `ffmpeg.py` |
| Gemini hết quota | `GEMINI_QUOTA` | `gemini._raise_for_response` |
| Gemini key sai | `GEMINI_INVALID_KEY` | như trên |
| Gemini không trả ảnh | `GEMINI_NO_IMAGE` → tự chuyển OpenCV (chế độ Tự động) | `jobs.py` |
| Ảnh không thể xử lý | `IMAGE_PROCESS_FAILED` | `imaging.py` |
| Không cấp quyền thư mục | `PERMISSION_DENIED` | `fs-save.ts` |
| Lỗi ghi file (thư mục mất, ổ đầy) | `WRITE_FAILED` | `fs-save.ts` |
| Mất kết nối mạng | `NETWORK_ERROR` (polling chịu được 5 lần lỗi liên tiếp) | `api.ts`, `page.tsx`, services |
| Vượt giới hạn gọi cục bộ / timeout Gemini | `LOCAL_RATE_LIMIT` / `GEMINI_TIMEOUT` | `settings_store.py`, `gemini.py` |
| Lỗi không lường trước | `INTERNAL` – bắt ở handler toàn cục, job chuyển trạng thái lỗi | `main.py`, `jobs.py` |

Lỗi Gemini **không làm hỏng job**: ảnh gốc vẫn được trả về kèm cảnh báo.

## 4. Quyết định kỹ thuật & giới hạn đã biết

1. **FastAPI thay vì Next.js API Routes**: FFmpeg/yt-dlp/OpenCV là hệ sinh thái Python; Next.js chỉ proxy `/api/*` (`next.config.mjs`) nên trình duyệt không bao giờ chạm tới key và không cần CORS.
2. **Gọi Gemini bằng REST (httpx)** thay vì SDK để giảm phụ thuộc. Model mặc định: phân tích `gemini-2.5-flash`, chỉnh sửa `gemini-2.5-flash-image`; đổi được trong Settings (nhập tên `gemini-*` bất kỳ qua `.env`).
3. **Ghép cục bộ sau khi Gemini sửa**: chống việc model sinh ảnh thay đổi mặt/màu/bố cục. Đánh đổi: nếu Gemini đặt box lệch nhiều, logo có thể chưa xóa hết → xem ô viền vùng phát hiện ở tab Ảnh gốc.
4. **Component UI viết theo chuẩn shadcn** (cva + tailwind-merge, `components.json` đã có) nhưng không phụ thuộc Radix để gọn cài đặt. Có thể thay dần bằng `npx shadcn@latest add <component>`.
5. **Trình duyệt không cho biết đường dẫn tuyệt đối** của thư mục đã chọn → UI hiển thị tên thư mục và ghi chú rõ. Không giả lập.
6. **Job lưu trong bộ nhớ** (mất khi restart backend) – phù hợp ứng dụng cá nhân chạy cục bộ. Lịch sử bền vững nằm ở IndexedDB trình duyệt.
7. **Phụ thuộc yt-dlp**: TikTok thay đổi thường xuyên; cần cập nhật yt-dlp định kỳ (đã có VS Code task “Cập nhật yt-dlp”).
8. Backend chỉ bind `127.0.0.1` – không mở ra mạng LAN.

## 5. Checklist nghiệm thu cho bên nhận

- [ ] Chạy `scripts\setup.ps1` không lỗi.
- [ ] Task “Chạy toàn bộ ứng dụng” → http://localhost:3000 hiển thị; header không báo “Backend chưa chạy”/“Thiếu FFmpeg”.
- [ ] Settings: nhập key → *Kiểm tra API Key* thành công → *Lưu* → header báo “Gemini: Đã cấu hình”.
- [ ] Link video công khai 9:16 → đủ 6 bước, ảnh gốc đúng độ phân giải.
- [ ] Chế độ “Tắt Gemini” → chỉ có ảnh gốc, bước 4–5 hiển thị “bỏ qua”.
- [ ] Sau phân tích hiện bảng duyệt: danh sách Chữ / Logo / Vật thể khớp ô trên ảnh.
- [ ] Chọn Xóa một khối chữ, Thay thế tên kênh bằng chữ mới, Thay thế logo bằng ảnh PNG, vẽ thêm 1 vùng → Áp dụng → slider Before/After đúng.
- [ ] Đổi lựa chọn và Áp dụng lại → ảnh mới thay ảnh cũ (chỉnh sửa #2).
- [ ] Bỏ tick xác nhận quyền → bị nhắc, không gửi chỉnh sửa.
- [ ] Nhập thời điểm 999 → báo lỗi + nút “Dùng giây X”.
- [ ] Link sai / video riêng tư → thông báo tiếng Việt.
- [ ] Chọn thư mục `D:\TikTok Images` → Lưu ảnh → file `tiktok_YYYYMMDD_001.jpg` xuất hiện; Lưu tất cả → số thứ tự tăng tiếp.
- [ ] Từ chối quyền thư mục → thông báo lỗi, ứng dụng không treo.
- [ ] Mở Firefox → lưu ảnh chuyển sang tải xuống thường.
- [ ] Lịch sử: reload trang vẫn còn; Mở/Lưu lại hoạt động.
- [ ] Mở DevTools › Network/Console: không có API key xuất hiện.

## 6. Việc đề xuất tiếp theo

1. Chạy checklist mục 5, ghi lại lỗi thực tế (đặc biệt phần yt-dlp với TikTok tại thời điểm chạy).
2. Thêm adapter LaMa/IOPaint chạy local cho chất lượng inpainting cao hơn khi không có quota Gemini.
3. Cho phép trích nhiều thời điểm một lần (vd. 1s, 3s, 5s) và xử lý hàng loạt nhiều URL.
4. Thêm cho phép người dùng chỉnh tay box logo trước khi gửi chỉnh sửa.
5. Đóng gói desktop (Tauri/Electron) để chọn được đường dẫn tuyệt đối và chạy 1 click.
6. Viết test tự động (pytest cho services, Playwright cho UI).

## 7. Danh sách bàn giao

- Mã nguồn đầy đủ: `tiktok-frame-extractor.zip` (backend, frontend, scripts, .vscode).
- Tài liệu: `README.md`, `BIEN_BAN_BAN_GIAO.md` (file này).
- Mẫu cấu hình: `backend/.env.example`, `frontend/.env.example`.
- Không bàn giao: API key, dữ liệu người dùng, video (theo thiết kế không lưu).

---

| Bên bàn giao | Bên nhận |
|---|---|
| Claude | ……………………… |
| Ngày: 03/12/2026 | Ngày: ……/……/2026 |
