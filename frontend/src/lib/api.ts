import type { ApiErrorBody, EditorEngine, Health, Job, ProcessOptions, PublicSettings, RegionAction } from "@/types";

export class ApiError extends Error {
  constructor(public body: ApiErrorBody, public status: number) {
    super(body.message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers || {}) }, cache: "no-store" });
  } catch {
    throw new ApiError({ code: "NETWORK_ERROR", message: "Mất kết nối mạng hoặc backend chưa chạy.", hint: "Kiểm tra backend FastAPI tại cổng 8000 (xem README)." }, 0);
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* không phải JSON */
  }
  if (!res.ok) {
    const err = (data as { error?: ApiErrorBody } | null)?.error;
    if (err) throw new ApiError(err, res.status);
    if (res.status === 500 && !data)
      throw new ApiError({ code: "BACKEND_DOWN", message: "Không kết nối được backend.", hint: "Hãy chạy backend: uvicorn app.main:app --port 8000" }, res.status);
    throw new ApiError({ code: "HTTP_" + res.status, message: `Máy chủ trả lỗi ${res.status}.`, hint: text.slice(0, 200) }, res.status);
  }
  return data as T;
}

export const api = {
  health: () => request<Health>("/api/health"),
  process: (opts: ProcessOptions) => request<Job>("/api/process", { method: "POST", body: JSON.stringify(opts) }),
  job: (id: string) => request<Job>(`/api/jobs/${id}`),
  edit: (id: string, body: { regions: RegionAction[]; editor: EditorEngine; rights_confirmed: boolean }) =>
    request<Job>(`/api/jobs/${id}/edit`, { method: "POST", body: JSON.stringify(body) }),
  settings: () => request<PublicSettings>("/api/settings"),
  saveSettings: (body: Partial<PublicSettings> & { api_key?: string; clear_api_key?: boolean }) =>
    request<PublicSettings>("/api/settings", { method: "PUT", body: JSON.stringify(body) }),
  testKey: (api_key?: string) => request<{ ok: boolean; model: string; model_version: string }>("/api/settings/test", { method: "POST", body: JSON.stringify({ api_key: api_key || null }) }),
  async imageBlob(url: string): Promise<Blob> {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new ApiError({ code: "IMAGE_GONE", message: "Không tải được ảnh từ máy chủ (có thể đã bị dọn dẹp)." }, res.status);
    return res.blob();
  },
};

export function errorText(e: unknown): { message: string; hint?: string | null } {
  if (e instanceof ApiError) return { message: e.body.message, hint: e.body.hint };
  if (e instanceof Error) return { message: e.message };
  return { message: "Đã xảy ra lỗi không xác định." };
}
