/**
 * Lưu ảnh vào thư mục người dùng chọn bằng File System Access API (Chrome/Edge trên Windows).
 * - Trình duyệt chỉ cho biết TÊN thư mục, không cho biết đường dẫn tuyệt đối (giới hạn bảo mật của trình duyệt).
 * - Nếu trình duyệt không hỗ trợ: dùng showSaveFilePicker hoặc tải file thông thường (không giả lập ghi ổ cứng).
 */
import { idb, STORES } from "./idb";
import { extFromMime, todayStamp } from "./utils";

type PermState = "granted" | "denied" | "prompt";
interface PermHandle {
  queryPermission(d: { mode: "readwrite" }): Promise<PermState>;
  requestPermission(d: { mode: "readwrite" }): Promise<PermState>;
}
export type DirHandle = FileSystemDirectoryHandle & PermHandle & { values(): AsyncIterable<FileSystemHandle> };

declare global {
  interface Window {
    showDirectoryPicker?: (o?: { id?: string; mode?: "read" | "readwrite"; startIn?: string }) => Promise<DirHandle>;
    showSaveFilePicker?: (o?: { suggestedName?: string; types?: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle>;
  }
}

const DIR_KEY = "save-dir";

export class SaveError extends Error {
  constructor(public code: "PERMISSION_DENIED" | "CANCELLED" | "WRITE_FAILED" | "UNSUPPORTED", message: string) {
    super(message);
  }
}

export const supportsDirectoryPicker = () => typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";

export async function pickDirectory(): Promise<DirHandle> {
  if (!supportsDirectoryPicker()) throw new SaveError("UNSUPPORTED", "Trình duyệt không hỗ trợ chọn thư mục. Hãy dùng Chrome hoặc Edge.");
  try {
    const h = await window.showDirectoryPicker!({ id: "tiktok-images", mode: "readwrite", startIn: "pictures" });
    await idb.put(STORES.kv, h, DIR_KEY).catch(() => undefined);
    return h;
  } catch (e) {
    if ((e as DOMException)?.name === "AbortError") throw new SaveError("CANCELLED", "Bạn đã hủy chọn thư mục.");
    if ((e as DOMException)?.name === "SecurityError" || (e as DOMException)?.name === "NotAllowedError")
      throw new SaveError("PERMISSION_DENIED", "Trình duyệt không cấp quyền truy cập thư mục này (thư mục hệ thống bị chặn). Hãy chọn thư mục khác, ví dụ D:\\TikTok Images.");
    throw new SaveError("WRITE_FAILED", "Không mở được hộp thoại chọn thư mục.");
  }
}

export async function loadSavedDirectory(): Promise<DirHandle | null> {
  try {
    return ((await idb.get<DirHandle>(STORES.kv, DIR_KEY)) as DirHandle) || null;
  } catch {
    return null;
  }
}

export async function forgetDirectory() {
  await idb.delete(STORES.kv, DIR_KEY).catch(() => undefined);
}

async function ensurePermission(dir: DirHandle): Promise<void> {
  const opts = { mode: "readwrite" as const };
  if ((await dir.queryPermission(opts)) === "granted") return;
  if ((await dir.requestPermission(opts)) === "granted") return;
  throw new SaveError("PERMISSION_DENIED", "Bạn chưa cấp quyền ghi vào thư mục đã chọn.");
}

/** Tìm số thứ tự tiếp theo dựa trên file đã có trong thư mục: tiktok_YYYYMMDD_NNN.ext */
async function nextIndex(dir: DirHandle, prefix: string): Promise<number> {
  let max = 0;
  const re = new RegExp(`^${prefix}_(\\d{3,})\\.`, "i");
  for await (const entry of dir.values()) {
    const m = entry.kind === "file" && entry.name.match(re);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return max + 1;
}

function fallbackCounter(prefix: string): number {
  try {
    const k = "counter:" + prefix;
    const n = parseInt(localStorage.getItem(k) || "0", 10) + 1;
    localStorage.setItem(k, String(n));
    return n;
  } catch {
    return Date.now() % 1000;
  }
}

export interface SaveItem {
  blob: Blob;
  suffix?: string; // ví dụ "_edited"
}

/** Ghi nhiều ảnh vào thư mục. Trả về danh sách tên file đã ghi. */
export async function saveToDirectory(dir: DirHandle, items: SaveItem[]): Promise<string[]> {
  await ensurePermission(dir);
  const prefix = `tiktok_${todayStamp()}`;
  let idx = await nextIndex(dir, prefix);
  const saved: string[] = [];
  for (const it of items) {
    const name = `${prefix}_${String(idx++).padStart(3, "0")}${it.suffix || ""}.${extFromMime(it.blob.type)}`;
    try {
      const fh = await dir.getFileHandle(name, { create: true });
      const w = await fh.createWritable();
      await w.write(it.blob);
      await w.close();
      saved.push(name);
    } catch (e) {
      const n = (e as DOMException)?.name;
      if (n === "NotAllowedError" || n === "SecurityError") throw new SaveError("PERMISSION_DENIED", "Mất quyền ghi vào thư mục. Hãy chọn lại thư mục lưu.");
      if (n === "NotFoundError") throw new SaveError("WRITE_FAILED", "Thư mục đã bị xóa hoặc di chuyển. Hãy chọn lại thư mục lưu.");
      if (n === "QuotaExceededError") throw new SaveError("WRITE_FAILED", "Ổ đĩa đã đầy, không thể ghi file.");
      throw new SaveError("WRITE_FAILED", `Lỗi ghi file ${name}.`);
    }
  }
  return saved;
}

/** Phương án dự phòng: hộp thoại "Lưu thành" (nếu có) hoặc tải xuống thông thường. */
export async function saveWithDialogOrDownload(item: SaveItem): Promise<string> {
  const ext = extFromMime(item.blob.type);
  const name = `tiktok_${todayStamp()}_${String(fallbackCounter(`tiktok_${todayStamp()}`)).padStart(3, "0")}${item.suffix || ""}.${ext}`;
  if (typeof window.showSaveFilePicker === "function") {
    try {
      const fh = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: "Ảnh", accept: { [item.blob.type || "image/jpeg"]: ["." + ext] } }] });
      const w = await (fh as FileSystemFileHandle & { createWritable(): Promise<FileSystemWritableFileStream> }).createWritable();
      await w.write(item.blob);
      await w.close();
      return fh.name;
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") throw new SaveError("CANCELLED", "Bạn đã hủy lưu ảnh.");
      throw new SaveError("WRITE_FAILED", "Không lưu được file qua hộp thoại.");
    }
  }
  downloadBlob(item.blob, name);
  return name;
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
