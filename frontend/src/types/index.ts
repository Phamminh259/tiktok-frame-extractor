export type ImageFormat = "jpg" | "png" | "webp";
export type GeminiMode = "off" | "analyze" | "analyze_edit";
export type EditorEngine = "auto" | "gemini" | "opencv";

export interface ProcessOptions {
  url: string;
  timestamp: number;
  format: ImageFormat;
  quality: number;
  gemini_mode: GeminiMode;
  editor: EditorEngine;
  auto_apply: boolean;
  rights_confirmed: boolean;
  logo_description: string;
  owned_logo?: string | null;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  hint?: string | null;
  suggested_timestamp?: number;
  duration?: number;
}

export interface StepState {
  key: string;
  label: string;
  state: "pending" | "active" | "done" | "skipped" | "error" | "waiting";
  detail?: string;
}

export interface ImageInfo {
  url: string;
  width: number;
  height: number;
  bytes: number;
  format: string;
  mime: string;
}

export type RegionActionType = "keep" | "remove" | "replace";

export interface Region {
  id: string;
  label: string;
  type: string;
  box_2d: [number, number, number, number];
  text_content?: string;
  matches_user_logo?: boolean;
  is_overlay?: boolean;
  confidence?: number;
  reason?: string;
  locked: boolean;
  suggested_action: RegionActionType;
  note?: string;
}

/** Lựa chọn của người dùng cho một vùng (gửi lên /api/jobs/{id}/edit). */
export interface RegionAction {
  id: string;
  label: string;
  type: string;
  box_2d: [number, number, number, number];
  action: RegionActionType;
  text_content?: string | null;
  replace_text?: string | null;
  replace_image?: string | null;
  locked?: boolean;
  manual?: boolean;
}

export interface Analysis {
  scene_summary: string;
  main_subject?: string;
  regions: Region[];
  quality: { score: number; sharpness?: string; exposure?: string; issues: string[] };
  recommendation: string;
}

export interface Job {
  id: string;
  status: "queued" | "running" | "review" | "editing" | "done" | "error";
  step: number;
  steps: StepState[];
  video: { title?: string; uploader?: string; id?: string; duration?: number; width?: number; height?: number; url?: string; aspect?: string };
  images: { original?: ImageInfo; edited?: ImageInfo & { version?: number } };
  last_actions: (Omit<RegionAction, "replace_image"> & { has_image?: boolean })[];
  edit_count: number;
  options?: Partial<ProcessOptions>;
  analysis: Analysis | null;
  warnings: string[];
  error: ApiErrorBody | null;
  engine: string | null;
  created: number;
  duration_ms: number;
}

export interface PublicSettings {
  has_api_key: boolean;
  api_key_masked: string;
  api_key_source: "settings" | "env" | "none";
  analysis_model: string;
  edit_model: string;
  timeout_seconds: number;
  max_calls_per_minute: number;
  max_calls_per_day: number;
  available_analysis_models: string[];
  available_edit_models: string[];
  usage: { last_minute: number; last_24h: number };
}

export interface Health {
  ok: boolean;
  ffmpeg: boolean;
  ffprobe: boolean;
  yt_dlp: string | null;
  gemini_configured: boolean;
}

/** Ảnh đã tải về trình duyệt (Blob) – dùng để lưu/hiển thị lại kể cả khi backend đã dọn file tạm. */
export interface StoredImage {
  kind: "original" | "edited";
  blob: Blob;
  width: number;
  height: number;
  format: string;
}

export interface HistoryEntry {
  id: string;
  url: string;
  createdAt: number;
  durationMs: number;
  status: "done" | "error";
  title?: string;
  thumb?: string;
  images: StoredImage[];
  error?: string;
  timestamp: number;
  job?: Job;
}
