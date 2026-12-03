"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link2, Loader2, ScanLine, X } from "lucide-react";
import type { ApiErrorBody, EditorEngine, HistoryEntry, Job, ProcessOptions, RegionAction, StoredImage } from "@/types";
import { api, ApiError } from "@/lib/api";
import { idb, STORES } from "@/lib/idb";
import { blobToThumb, isTikTokUrl } from "@/lib/utils";
import { useSaveFolder } from "@/hooks/use-save-folder";
import { Header } from "@/components/header";
import { ConfigPanel } from "@/components/config-panel";
import { ProgressSteps } from "@/components/progress-steps";
import { ResultView, type LocalImage } from "@/components/result-view";
import { HistoryList } from "@/components/history-list";
import { ReviewPanel } from "@/components/review-panel";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

type Opts = Omit<ProcessOptions, "url">;
const DEFAULT_OPTS: Opts = {
  timestamp: 3, format: "jpg", quality: 95, gemini_mode: "analyze_edit", editor: "auto",
  auto_apply: false, rights_confirmed: false, logo_description: "", owned_logo: null,
};
const OPTS_KEY = "process-options";
const BUSY = new Set(["queued", "running", "editing"]);

export default function Home() {
  const toast = useToast();
  const folder = useSaveFolder();
  const [url, setUrl] = useState("");
  const [opts, setOpts] = useState<Opts>(DEFAULT_OPTS);
  const [job, setJob] = useState<Job | null>(null);
  const [jobLive, setJobLive] = useState(false); // backend còn giữ frame để chỉnh sửa tiếp?
  const [images, setImages] = useState<{ original?: LocalImage; edited?: LocalImage }>({});
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [running, setRunning] = useState(false);
  const [editing, setEditing] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const objectUrls = useRef<string[]>([]);
  const cancelled = useRef(false);
  const meta = useRef<{ url: string; timestamp: number; createdAt: number }>({ url: "", timestamp: 3, createdAt: 0 });

  // Khôi phục tùy chọn + lịch sử
  useEffect(() => {
    try {
      const saved = localStorage.getItem(OPTS_KEY);
      if (saved) setOpts({ ...DEFAULT_OPTS, ...JSON.parse(saved), owned_logo: null });
    } catch { /* bỏ qua */ }
    idb.getAll<HistoryEntry>(STORES.history).then((h) => setHistory((cur) => { const ids = new Set(cur.map((x) => x.id)); return [...cur, ...h.filter((x) => !ids.has(x.id))].sort((a, b) => b.createdAt - a.createdAt); })).catch(() => undefined);
    return () => { cancelled.current = true; objectUrls.current.forEach(URL.revokeObjectURL); };
  }, []);

  useEffect(() => {
    try {
      const { owned_logo: _l, ...rest } = opts;
      localStorage.setItem(OPTS_KEY, JSON.stringify(rest));
    } catch { /* bỏ qua */ }
  }, [opts]);

  const showImages = useCallback((stored: StoredImage[]) => {
    objectUrls.current.forEach(URL.revokeObjectURL);
    objectUrls.current = [];
    const out: { original?: LocalImage; edited?: LocalImage } = {};
    for (const s of stored) {
      const u = URL.createObjectURL(s.blob);
      objectUrls.current.push(u);
      out[s.kind] = { blob: s.blob, url: u, width: s.width, height: s.height, format: s.format };
    }
    setImages(out);
  }, []);

  const addHistory = useCallback(async (entry: HistoryEntry) => {
    setHistory((h) => [entry, ...h.filter((x) => x.id !== entry.id)].slice(0, 100));
    try { await idb.put(STORES.history, entry); } catch { toast({ tone: "error", title: "Không lưu được lịch sử (bộ nhớ trình duyệt đầy?)" }); }
  }, [toast]);

  /** Hỏi trạng thái tới khi job không còn bận. */
  const poll = useCallback(async (first: Job): Promise<Job> => {
    let current = first;
    let netFails = 0;
    setJob(current);
    while (!cancelled.current && BUSY.has(current.status)) {
      await new Promise((r) => setTimeout(r, 800));
      try {
        current = await api.job(current.id);
        netFails = 0;
        setJob(current);
      } catch (e) {
        if (++netFails >= 5) throw e; // chịu được vài lần mất mạng ngắn
      }
    }
    return current;
  }, []);

  /** Tải ảnh về trình duyệt + cập nhật lịch sử. */
  const syncImages = useCallback(async (current: Job) => {
    const stored: StoredImage[] = [];
    for (const kind of ["original", "edited"] as const) {
      const info = current.images[kind];
      if (info) stored.push({ kind, blob: await api.imageBlob(`${info.url}?v=${current.edit_count}`), width: info.width, height: info.height, format: info.format });
    }
    showImages(stored);
    const thumbSrc = stored.find((x) => x.kind === "edited") || stored[0];
    const m = meta.current;
    await addHistory({
      id: current.id, url: m.url, createdAt: m.createdAt, durationMs: current.duration_ms, status: "done", title: current.video.title,
      thumb: thumbSrc ? await blobToThumb(thumbSrc.blob).catch(() => undefined) : undefined, images: stored, timestamp: m.timestamp, job: current,
    });
  }, [addHistory, showImages]);

  const run = useCallback(async (targetUrl: string, o: Opts) => {
    setError(null);
    if (!targetUrl.trim()) return setError({ code: "INVALID_URL", message: "Vui lòng nhập link TikTok." });
    if (!isTikTokUrl(targetUrl)) return setError({ code: "INVALID_URL", message: "Link TikTok không hợp lệ.", hint: "Ví dụ: https://www.tiktok.com/@user/video/1234567890 hoặc https://vm.tiktok.com/xxxx/" });

    setRunning(true);
    setJob(null);
    setJobLive(false);
    setImages({});
    meta.current = { url: targetUrl.trim(), timestamp: o.timestamp, createdAt: Date.now() };
    try {
      const current = await poll(await api.process({ url: targetUrl.trim(), ...o }));
      if (current.status === "error") {
        setError(current.error);
        await addHistory({ id: current.id, url: targetUrl, createdAt: meta.current.createdAt, durationMs: current.duration_ms, status: "error", title: current.video.title, images: [], error: current.error?.message, timestamp: o.timestamp, job: current });
        return;
      }
      setJobLive(true);
      await syncImages(current);
      if (current.status === "review")
        toast({ tone: "info", title: "Đã phân tích xong", desc: `Gemini tìm thấy ${current.analysis?.regions.length ?? 0} vùng. Chọn Giữ / Xóa / Thay thế rồi bấm Áp dụng.` });
      else toast({ tone: "success", title: "Đã xử lý xong", desc: current.images.edited ? "Ảnh gốc và ảnh đã chỉnh sửa sẵn sàng." : "Ảnh gốc đã sẵn sàng." });
    } catch (e) {
      setError(e instanceof ApiError ? e.body : { code: "UNKNOWN", message: "Đã xảy ra lỗi không xác định." });
    } finally {
      setRunning(false);
    }
  }, [addHistory, poll, syncImages, toast]);

  const applyEdit = useCallback(async (regions: RegionAction[], editor: EditorEngine) => {
    if (!job) return;
    setEditing(true);
    setError(null);
    try {
      const current = await poll(await api.edit(job.id, { regions, editor, rights_confirmed: opts.rights_confirmed }));
      if (current.error) {
        setError(current.error);
        toast({ tone: "error", title: current.error.message, desc: current.error.hint || undefined });
        return;
      }
      await syncImages(current);
      toast({ tone: "success", title: `Đã áp dụng chỉnh sửa #${current.edit_count}`, desc: `Engine: ${current.engine}. Xem tab So sánh Before/After.` });
    } catch (e) {
      const body = e instanceof ApiError ? e.body : { code: "UNKNOWN", message: "Đã xảy ra lỗi không xác định." };
      if (body.code === "NOT_FOUND") setJobLive(false);
      setError(body);
    } finally {
      setEditing(false);
    }
  }, [job, opts.rights_confirmed, poll, syncImages, toast]);

  const openHistory = async (e: HistoryEntry) => {
    if (!e.job) return;
    setError(null);
    setUrl(e.url);
    meta.current = { url: e.url, timestamp: e.timestamp, createdAt: e.createdAt };
    showImages(e.images);
    window.scrollTo({ top: 0, behavior: "smooth" });
    try {
      const live = await api.job(e.job.id); // backend còn giữ frame -> cho chỉnh sửa tiếp
      setJob(live);
      setJobLive(true);
    } catch {
      setJob(e.job);
      setJobLive(false);
    }
  };

  const deleteHistory = async (id: string) => {
    setHistory((h) => h.filter((x) => x.id !== id));
    await idb.delete(STORES.history, id).catch(() => undefined);
  };

  const clearHistory = async () => {
    if (!confirm("Xóa toàn bộ lịch sử và ảnh đã lưu trong trình duyệt?")) return;
    setHistory([]);
    await idb.clear(STORES.history).catch(() => undefined);
  };

  const hasImages = !!(images.original || images.edited);
  const canReview = !!job && jobLive && !!job.analysis && job.options?.gemini_mode === "analyze_edit" && !!images.original;

  return (
    <>
      <Header />
      <main className="container grid gap-5 py-6 lg:grid-cols-[400px_1fr]">
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle><Link2 /> Link TikTok</CardTitle>
              <CardDescription>Video được đọc trực tiếp qua luồng mạng, không tải về máy bạn.</CardDescription>
            </CardHeader>
            <CardContent>
              <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (!running) run(url, opts); }}>
                <div className="relative">
                  <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.tiktok.com/@user/video/…" disabled={running} className="pr-9" maxLength={500} autoFocus />
                  {url && !running && (
                    <button type="button" onClick={() => { setUrl(""); setError(null); }} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground" aria-label="Xóa URL"><X className="size-4" /></button>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button type="submit" className="flex-1" disabled={running}>{running ? <Loader2 className="animate-spin" /> : <ScanLine />} {running ? "Đang xử lý…" : "Phân tích video"}</Button>
                  <Button type="button" variant="outline" disabled={running || !url} onClick={() => { setUrl(""); setError(null); }}>Xóa URL</Button>
                </div>
              </form>
            </CardContent>
          </Card>
          <ConfigPanel value={opts} onChange={setOpts} disabled={running} />
        </div>

        <div className="space-y-5">
          {error && (
            <Alert tone="error" title={error.message}>
              {error.hint && <p>{error.hint}</p>}
              {error.suggested_timestamp != null && (
                <Button size="sm" variant="secondary" className="mt-2" onClick={() => { const o = { ...opts, timestamp: error.suggested_timestamp! }; setOpts(o); run(url, o); }}>
                  Dùng giây {error.suggested_timestamp} và thử lại
                </Button>
              )}
            </Alert>
          )}
          {(running || editing || (job && !hasImages)) && <ProgressSteps steps={job?.steps} />}
          {canReview && job && (
            <ReviewPanel key={`review-${job.id}`} job={job} imageUrl={images.original!.url} rights={opts.rights_confirmed}
              onRightsChange={(v) => setOpts({ ...opts, rights_confirmed: v })} defaultEditor={opts.editor} busy={editing} onApply={applyEdit} />
          )}
          {job && hasImages && !jobLive && job.analysis && job.options?.gemini_mode === "analyze_edit" && (
            <Alert tone="info" title="Phiên chỉnh sửa trên máy chủ đã hết hạn">Bấm “Phân tích video” lại để tiếp tục chỉnh sửa ảnh này.</Alert>
          )}
          {job && hasImages && <ResultView key={`result-${job.id}`} job={job} images={images} folder={folder} />}
          {!job && !running && !error && (
            <Card className="grid min-h-[260px] place-items-center p-8 text-center">
              <div className="space-y-2">
                <ScanLine className="mx-auto size-10 text-violet-400" />
                <p className="font-medium">Dán link TikTok và nhấn “Phân tích video”</p>
                <p className="text-sm text-muted-foreground">Mặc định trích xuất frame tại giây thứ 3, phân tích bằng Gemini và chỉ xóa logo bạn sở hữu.</p>
              </div>
            </Card>
          )}
          <HistoryList items={history} folder={folder} onOpen={openHistory} onRetry={(e) => { setUrl(e.url); run(e.url, { ...opts, timestamp: e.timestamp }); }} onDelete={deleteHistory} onClear={clearHistory} />
        </div>
      </main>
    </>
  );
}
