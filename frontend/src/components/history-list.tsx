"use client";
import { CheckCircle2, Eye, FolderDown, History, Save, Trash2, XCircle } from "lucide-react";
import type { HistoryEntry } from "@/types";
import type { SaveFolder } from "@/hooks/use-save-folder";
import { formatDuration, formatTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface Props {
  items: HistoryEntry[];
  folder: SaveFolder;
  onOpen: (e: HistoryEntry) => void;
  onRetry: (e: HistoryEntry) => void;
  onDelete: (id: string) => void;
  onClear: () => void;
}

export function HistoryList({ items, folder, onOpen, onRetry, onDelete, onClear }: Props) {
  const saveAll = () => folder.save(items.flatMap((e) => e.images.map((i) => ({ blob: i.blob, suffix: i.kind === "edited" ? "_edited" : "" }))));
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-2 space-y-0">
        <div>
          <CardTitle><History /> Lịch sử</CardTitle>
          <CardDescription>Lưu cục bộ trong trình duyệt (IndexedDB), gồm cả ảnh.</CardDescription>
        </div>
        {items.length > 0 && (
          <div className="flex gap-1">
            <Button size="sm" variant="secondary" disabled={folder.busy} onClick={saveAll}><FolderDown /> Lưu tất cả</Button>
            <Button size="sm" variant="ghost" onClick={onClear} aria-label="Xóa lịch sử"><Trash2 /></Button>
          </div>
        )}
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Chưa có video nào được xử lý.</p>
        ) : (
          <ul className="max-h-[520px] space-y-2 overflow-y-auto pr-1">
            {items.map((e, idx) => (
              <li key={`${e.id}-${idx}`} className="group flex gap-3 rounded-xl border bg-background/40 p-2 transition-colors hover:border-violet-500/40">
                <div className="checker size-16 shrink-0 overflow-hidden rounded-lg">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {e.thumb ? <img src={e.thumb} alt="" className="size-full object-cover" /> : <div className="grid size-full place-items-center text-muted-foreground"><XCircle className="size-5" /></div>}
                </div>
                <div className="min-w-0 flex-1 text-xs">
                  <p className="truncate text-sm font-medium" title={e.url}>{e.title || e.url}</p>
                  <p className="truncate text-muted-foreground">{e.url}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-muted-foreground">
                    {e.status === "done" ? <CheckCircle2 className="size-3 text-emerald-400" /> : <XCircle className="size-3 text-red-400" />}
                    {e.status === "done" ? "Thành công" : e.error || "Lỗi"} · {formatTime(e.createdAt)} · {formatDuration(e.durationMs)} · giây {e.timestamp}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col gap-1 sm:flex-row sm:items-center">
                  {e.images.length > 0 ? (
                    <>
                      <Button size="icon" variant="ghost" onClick={() => onOpen(e)} title="Mở ảnh"><Eye /></Button>
                      <Button size="icon" variant="ghost" disabled={folder.busy} title="Lưu lại"
                        onClick={() => folder.save(e.images.map((i) => ({ blob: i.blob, suffix: i.kind === "edited" ? "_edited" : "" })))}><Save /></Button>
                    </>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => onRetry(e)}>Thử lại</Button>
                  )}
                  <Button size="icon" variant="ghost" onClick={() => onDelete(e.id)} title="Xóa"><Trash2 /></Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
