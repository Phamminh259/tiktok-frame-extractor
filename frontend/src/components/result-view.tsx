"use client";
import { useEffect, useState } from "react";
import { Download, FolderDown, ImageIcon, Maximize2, Save, ScanSearch, Sparkles } from "lucide-react";
import type { Job } from "@/types";
import type { SaveFolder } from "@/hooks/use-save-folder";
import { cn, extFromMime, formatBytes, formatDuration, todayStamp } from "@/lib/utils";
import { downloadBlob } from "@/lib/fs-save";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/alert";
import { CompareSlider } from "./compare-slider";
import { SaveFolderBar } from "./save-folder-bar";

export interface LocalImage { blob: Blob; url: string; width: number; height: number; format: string }

type Tab = "compare" | "original" | "edited";

export function ResultView({ job, images, folder }: { job: Job; images: { original?: LocalImage; edited?: LocalImage }; folder: SaveFolder }) {
  const hasEdited = !!images.edited;
  const [tab, setTab] = useState<Tab>(hasEdited ? "compare" : "original");
  useEffect(() => { if (hasEdited) setTab("compare"); }, [hasEdited, images.edited?.url]);
  const [zoom, setZoom] = useState<LocalImage | null>(null);
  const a = job.analysis;
  const current = tab === "edited" ? images.edited : images.original;

  const saveAll = () => folder.save([
    ...(images.original ? [{ blob: images.original.blob }] : []),
    ...(images.edited ? [{ blob: images.edited.blob, suffix: "_edited" }] : []),
  ]);

  const download = (img: LocalImage, suffix = "") => downloadBlob(img.blob, `tiktok_${todayStamp()}_${job.id.slice(0, 6)}${suffix}.${extFromMime(img.blob.type)}`);

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle><ImageIcon /> Kết quả</CardTitle>
        <div className="flex flex-wrap gap-1.5">
          {job.video.aspect && <Badge tone="info">{job.video.aspect}</Badge>}
          {job.video.duration != null && <Badge>Video {job.video.duration.toFixed(1)}s</Badge>}
          {job.engine && <Badge tone="violet"><Sparkles /> {job.engine}</Badge>}
          <Badge>Xử lý {formatDuration(job.duration_ms)}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {job.video.title && <p className="line-clamp-2 text-sm text-muted-foreground">{job.video.uploader && <b className="text-foreground">@{job.video.uploader}: </b>}{job.video.title}</p>}
        {job.warnings.map((w, i) => <Alert key={i} tone="warning" title={w} />)}

        <div className="flex flex-wrap gap-1 rounded-lg bg-secondary/60 p-1 text-sm">
          {(["compare", "original", "edited"] as Tab[]).map((t) => (
            <button key={t} disabled={t !== "original" && !hasEdited} onClick={() => setTab(t)}
              className={cn("flex-1 rounded-md px-3 py-1.5 transition-colors disabled:opacity-40", tab === t ? "bg-background shadow" : "hover:bg-background/50")}>
              {t === "compare" ? "So sánh Before/After" : t === "original" ? "Ảnh gốc" : "Ảnh đã xử lý"}
            </button>
          ))}
        </div>

        {tab === "compare" && images.original && images.edited ? (
          <CompareSlider before={images.original.url} after={images.edited.url} />
        ) : current ? (
          <div className="checker relative overflow-hidden rounded-xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={current.url} alt={tab} className="mx-auto block max-h-[70vh] w-auto" />
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          {(["original", "edited"] as const).map((k) => {
            const img = images[k];
            const info = job.images[k];
            if (!img || !info) return null;
            return (
              <div key={k} className="rounded-xl border bg-background/40 p-3 text-sm">
                <p className="mb-2 font-medium">{k === "original" ? "Ảnh gốc" : "Ảnh đã xử lý"}</p>
                <dl className="mb-3 grid grid-cols-3 gap-1 text-xs text-muted-foreground">
                  <div><dt>Độ phân giải</dt><dd className="text-foreground">{info.width}×{info.height}</dd></div>
                  <div><dt>Dung lượng</dt><dd className="text-foreground">{formatBytes(info.bytes)}</dd></div>
                  <div><dt>Định dạng</dt><dd className="text-foreground">{info.format}</dd></div>
                </dl>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="secondary" onClick={() => setZoom(img)}><Maximize2 /> Phóng to</Button>
                  <Button size="sm" variant="secondary" onClick={() => download(img, k === "edited" ? "_edited" : "")}><Download /> Tải ảnh</Button>
                  <Button size="sm" variant="outline" disabled={folder.busy} onClick={() => folder.save([{ blob: img.blob, suffix: k === "edited" ? "_edited" : "" }])}><Save /> Lưu ảnh</Button>
                </div>
              </div>
            );
          })}
        </div>

        <SaveFolderBar folder={folder} />
        <Button className="w-full" disabled={folder.busy} onClick={saveAll}><FolderDown /> Lưu tất cả {folder.dirName ? `vào “${folder.dirName}”` : ""}</Button>

        {a && (
          <div className="space-y-3 rounded-xl border bg-background/40 p-4 text-sm">
            <p className="flex items-center gap-2 font-medium"><ScanSearch className="size-4 text-sky-400" /> Phân tích Gemini</p>
            <p className="text-muted-foreground">{a.scene_summary}</p>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge tone={a.quality.score >= 75 ? "success" : a.quality.score >= 50 ? "warning" : "danger"}>Chất lượng {a.quality.score}/100</Badge>
              {a.quality.sharpness && <Badge>Độ nét: {a.quality.sharpness}</Badge>}
              {a.quality.exposure && <Badge>Phơi sáng: {a.quality.exposure}</Badge>}
            </div>
            {a.quality.issues.length > 0 && <ul className="list-inside list-disc text-xs text-muted-foreground">{a.quality.issues.map((x, i) => <li key={i}>{x}</li>)}</ul>}
            {job.last_actions.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Lần chỉnh sửa #{job.edit_count}: {job.last_actions.filter((x) => x.action === "remove").length} vùng xóa,{" "}
                {job.last_actions.filter((x) => x.action === "replace").length} vùng thay thế.
              </p>
            )}
            <Alert tone="info" title="Đề xuất">{a.recommendation}</Alert>
          </div>
        )}
      </CardContent>

      <Dialog open={!!zoom} onClose={() => setZoom(null)} title={zoom ? `${zoom.width}×${zoom.height} · ${zoom.format}` : ""}>
        {zoom && (
          <div className="checker max-h-[85vh] overflow-auto rounded-xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={zoom.url} alt="Phóng to" className="mx-auto block max-w-none" style={{ width: zoom.width > 1600 ? "100%" : zoom.width }} />
          </div>
        )}
      </Dialog>
    </Card>
  );
}
