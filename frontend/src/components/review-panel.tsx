"use client";
import { useMemo, useRef, useState } from "react";
import { Eraser, ImagePlus, Loader2, Lock, MousePointerSquareDashed, PenLine, Replace, ShieldCheck, Trash2, Wand2, X } from "lucide-react";
import type { EditorEngine, Job, RegionAction, RegionActionType } from "@/types";
import { cn, fileToDataUrl } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";

export const TYPE_LABEL: Record<string, string> = {
  channel_logo: "Logo kênh", text: "Chữ", object: "Vật thể", platform_watermark: "Watermark nền tảng", attribution: "Ghi công",
  third_party_logo: "Logo thương hiệu", ai_disclosure: "Nhãn AI", other: "Khác", manual: "Vẽ tay",
};
const GROUPS: Record<string, string[]> = {
  all: [],
  text: ["text", "attribution"],
  logo: ["channel_logo", "platform_watermark", "third_party_logo", "ai_disclosure"],
  object: ["object", "other", "manual"],
};
const GROUP_LABEL: Record<string, string> = { all: "Tất cả", text: "Chữ", logo: "Logo", object: "Vật thể / thủ công" };
const ACTION_STYLE: Record<RegionActionType, string> = {
  keep: "border-slate-300/70 border-dashed",
  remove: "border-red-400 bg-red-500/20",
  replace: "border-sky-400 bg-sky-500/20",
};

interface Props {
  job: Job;
  imageUrl: string;
  rights: boolean;
  onRightsChange: (v: boolean) => void;
  defaultEditor: EditorEngine;
  busy: boolean;
  onApply: (regions: RegionAction[], editor: EditorEngine) => void;
}

function initActions(job: Job): RegionAction[] {
  const prev = new Map(job.last_actions.map((a) => [a.id, a]));
  const base: RegionAction[] = (job.analysis?.regions || []).map((r) => {
    const p = prev.get(r.id);
    return {
      id: r.id, label: r.label, type: r.type, box_2d: r.box_2d, text_content: r.text_content, locked: r.locked,
      action: r.locked ? "keep" : p?.action ?? r.suggested_action, replace_text: p?.replace_text ?? null, replace_image: null,
    };
  });
  const manual = job.last_actions.filter((a) => a.id.startsWith("m")).map((a) => ({ ...a, replace_image: null, manual: true }));
  // Đảm bảo id duy nhất (key React + map lựa chọn)
  const seen = new Set<string>();
  return [...base, ...manual].map((a, i) => {
    const id = !a.id || seen.has(a.id) ? `${a.id || "r"}_${i}` : a.id;
    seen.add(id);
    return { ...a, id };
  });
}

export function ReviewPanel({ job, imageUrl, rights, onRightsChange, defaultEditor, busy, onApply }: Props) {
  const toast = useToast();
  const [actions, setActions] = useState<RegionAction[]>(() => initActions(job));
  const [group, setGroup] = useState("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [drawMode, setDrawMode] = useState(false);
  const [draft, setDraft] = useState<[number, number, number, number] | null>(null);
  const [editor, setEditor] = useState<EditorEngine>(defaultEditor);
  const imgRef = useRef<HTMLImageElement>(null);
  const start = useRef<[number, number] | null>(null);

  const visible = useMemo(() => actions.filter((a) => group === "all" || GROUPS[group].includes(a.type)), [actions, group]);
  const counts = useMemo(() => ({
    remove: actions.filter((a) => a.action === "remove").length,
    replace: actions.filter((a) => a.action === "replace").length,
  }), [actions]);

  const update = (id: string, patch: Partial<RegionAction>) => setActions((s) => s.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  const bulk = (types: string[] | null, action: RegionActionType) =>
    setActions((s) => s.map((a) => (!a.locked && (!types || types.includes(a.type)) ? { ...a, action } : a)));

  // ---- Vẽ vùng thủ công (tọa độ chuẩn hóa 0-1000: [ymin, xmin, ymax, xmax]) ----
  const toNorm = (e: React.PointerEvent): [number, number] => {
    const r = imgRef.current!.getBoundingClientRect();
    return [Math.max(0, Math.min(1000, ((e.clientY - r.top) / r.height) * 1000)), Math.max(0, Math.min(1000, ((e.clientX - r.left) / r.width) * 1000))];
  };
  const onDown = (e: React.PointerEvent) => {
    if (!drawMode) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    start.current = toNorm(e);
    setDraft([start.current[0], start.current[1], start.current[0], start.current[1]]);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drawMode || !start.current) return;
    const [y, x] = toNorm(e);
    const [y0, x0] = start.current;
    setDraft([Math.min(y0, y), Math.min(x0, x), Math.max(y0, y), Math.max(x0, x)]);
  };
  const onUp = () => {
    if (!drawMode || !start.current || !draft) return;
    start.current = null;
    if (draft[2] - draft[0] > 8 && draft[3] - draft[1] > 8) {
      const n = actions.filter((a) => a.manual).length + 1;
      const id = `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      setActions((s) => [...s, { id, label: `Vùng thủ công ${n}`, type: "manual", box_2d: draft.map(Math.round) as RegionAction["box_2d"], action: "remove", manual: true }]);
      setSelected(id);
    }
    setDraft(null);
  };

  const onReplaceImage = async (id: string, f?: File) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) return toast({ tone: "error", title: "File thay thế phải là ảnh" });
    if (f.size > 5 * 1024 * 1024) return toast({ tone: "error", title: "Ảnh thay thế tối đa 5 MB" });
    update(id, { replace_image: await fileToDataUrl(f), action: "replace" });
  };

  const apply = () => {
    if (!rights) return toast({ tone: "error", title: "Vui lòng tick xác nhận quyền chỉnh sửa nội dung" });
    const bad = actions.find((a) => a.action === "replace" && !a.replace_text?.trim() && !a.replace_image);
    if (bad) { setSelected(bad.id); return toast({ tone: "error", title: `“${bad.label}”: nhập chữ hoặc chọn ảnh thay thế` }); }
    if (!counts.remove && !counts.replace) return toast({ tone: "info", title: "Chưa có vùng nào được chọn Xóa hoặc Thay thế" });
    onApply(actions.map(({ manual: _m, ...a }) => a), editor);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle><MousePointerSquareDashed /> Duyệt & chỉnh sửa vùng</CardTitle>
        <CardDescription>Chọn Giữ / Xóa / Thay thế cho từng chữ, logo, vật thể. Bấm “Vẽ vùng” để tự khoanh vùng Gemini bỏ sót.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="space-y-2">
          <div className="checker flex justify-center overflow-hidden rounded-xl">
            <div className={cn("relative inline-block touch-none select-none", drawMode && "cursor-crosshair")} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img ref={imgRef} src={imageUrl} alt="Frame gốc" className="block max-h-[60vh] w-auto max-w-full" draggable={false} />
              {actions.map((a) => (
                <button key={a.id} type="button" onClick={() => !drawMode && setSelected(a.id)}
                  className={cn("absolute border-2 transition-colors", ACTION_STYLE[a.action], a.locked && "border-amber-300", selected === a.id && "ring-2 ring-violet-400 ring-offset-1 ring-offset-black", drawMode && "pointer-events-none")}
                  style={{ top: `${a.box_2d[0] / 10}%`, left: `${a.box_2d[1] / 10}%`, height: `${(a.box_2d[2] - a.box_2d[0]) / 10}%`, width: `${(a.box_2d[3] - a.box_2d[1]) / 10}%` }}
                  title={a.label}>
                  <span className="absolute -top-4 left-0 max-w-[160px] truncate whitespace-nowrap rounded bg-black/75 px-1 text-[10px] leading-4">{a.label}</span>
                </button>
              ))}
              {draft && (
                <div className="pointer-events-none absolute border-2 border-violet-400 bg-violet-400/20"
                  style={{ top: `${draft[0] / 10}%`, left: `${draft[1] / 10}%`, height: `${(draft[2] - draft[0]) / 10}%`, width: `${(draft[3] - draft[1]) / 10}%` }} />
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
            <Button size="sm" variant={drawMode ? "default" : "secondary"} onClick={() => setDrawMode(!drawMode)}><PenLine /> {drawMode ? "Đang vẽ – kéo chuột trên ảnh" : "Vẽ vùng"}</Button>
            <span className="inline-flex items-center gap-1"><i className="size-2.5 rounded-sm bg-red-400" /> Xóa</span>
            <span className="inline-flex items-center gap-1"><i className="size-2.5 rounded-sm bg-sky-400" /> Thay thế</span>
            <span className="inline-flex items-center gap-1"><i className="size-2.5 rounded-sm border border-dashed border-slate-300" /> Giữ</span>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap gap-1 rounded-lg bg-secondary/60 p-1 text-xs">
            {Object.keys(GROUPS).map((g) => (
              <button key={g} onClick={() => setGroup(g)} className={cn("flex-1 rounded-md px-2 py-1.5", group === g ? "bg-background shadow" : "hover:bg-background/50")}>
                {GROUP_LABEL[g]} ({actions.filter((a) => g === "all" || GROUPS[g].includes(a.type)).length})
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="outline" onClick={() => bulk(GROUPS.text, "remove")}><Eraser /> Xóa tất cả chữ</Button>
            <Button size="sm" variant="outline" onClick={() => bulk(["channel_logo"], "remove")}><Eraser /> Xóa logo kênh</Button>
            <Button size="sm" variant="ghost" onClick={() => bulk(null, "keep")}>Giữ tất cả</Button>
          </div>

          <ul className="max-h-[46vh] space-y-2 overflow-y-auto pr-1">
            {visible.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">Không có vùng nào. Hãy dùng “Vẽ vùng”.</li>}
            {visible.map((a) => (
              <li key={a.id} onClick={() => setSelected(a.id)}
                className={cn("space-y-2 rounded-xl border bg-background/40 p-2.5 text-xs transition-colors", selected === a.id && "border-violet-500/60 bg-violet-500/5")}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{a.label}</p>
                    <p className="text-muted-foreground">
                      <Badge className="mr-1">{TYPE_LABEL[a.type] || a.type}</Badge>
                      {a.text_content && <span className="break-words">“{a.text_content}”</span>}
                    </p>
                  </div>
                  {a.manual && (
                    <button onClick={(e) => { e.stopPropagation(); setActions((s) => s.filter((x) => x.id !== a.id)); }} className="p-1 text-muted-foreground hover:text-red-300" aria-label="Xóa vùng vẽ tay"><Trash2 className="size-3.5" /></button>
                  )}
                </div>
                {a.locked ? (
                  <p className="flex items-center gap-1.5 text-amber-300"><Lock className="size-3" /> Nhãn công bố AI luôn được giữ nguyên.</p>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-1 rounded-lg bg-secondary/60 p-0.5">
                      {(["keep", "remove", "replace"] as RegionActionType[]).map((act) => (
                        <button key={act} onClick={(e) => { e.stopPropagation(); update(a.id, { action: act }); }}
                          className={cn("flex items-center justify-center gap-1 rounded-md py-1.5 transition-colors",
                            a.action === act ? (act === "remove" ? "bg-red-500/80 text-white" : act === "replace" ? "bg-sky-500/80 text-white" : "bg-background shadow") : "hover:bg-background/50")}>
                          {act === "keep" ? "Giữ" : act === "remove" ? <><Eraser className="size-3" /> Xóa</> : <><Replace className="size-3" /> Thay thế</>}
                        </button>
                      ))}
                    </div>
                    {a.action === "replace" && (
                      <div className="space-y-1.5" onClick={(e) => e.stopPropagation()}>
                        <Input className="h-8 text-xs" placeholder="Chữ thay thế, vd: @kenhmoi" maxLength={200} value={a.replace_text ?? ""}
                          onChange={(e) => update(a.id, { replace_text: e.target.value })} />
                        {a.replace_image ? (
                          <div className="flex items-center gap-2 rounded-lg border bg-background/50 p-1.5">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={a.replace_image} alt="" className="size-8 rounded object-contain" />
                            <span className="flex-1">Ảnh/logo thay thế (dán vừa khít vùng)</span>
                            <button onClick={() => update(a.id, { replace_image: null })} aria-label="Bỏ ảnh"><X className="size-3.5" /></button>
                          </div>
                        ) : (
                          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed px-2.5 py-1.5 text-muted-foreground hover:bg-secondary">
                            <ImagePlus className="size-3.5" /> Hoặc chọn ảnh/logo thay thế (PNG nền trong suốt là đẹp nhất)
                            <input type="file" accept="image/*" className="hidden" onChange={(e) => onReplaceImage(a.id, e.target.files?.[0])} />
                          </label>
                        )}
                      </div>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>

          <div className="space-y-2.5 rounded-xl border border-violet-500/20 bg-violet-500/5 p-3">
            <label className="flex items-start gap-2 text-xs text-muted-foreground">
              <input type="checkbox" className="mt-0.5 accent-violet-500" checked={rights} onChange={(e) => onRightsChange(e.target.checked)} />
              <span><ShieldCheck className="mr-1 inline size-3.5 text-violet-400" />Tôi xác nhận có quyền chỉnh sửa nội dung video này.</span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-[200px] flex-1">
                <Select value={editor} onValueChange={(v) => setEditor(v as EditorEngine)} options={[
                  { value: "auto", label: "Tự động (Gemini → OpenCV)" }, { value: "gemini", label: "Chỉ Gemini" }, { value: "opencv", label: "OpenCV (offline)" },
                ]} />
              </div>
              <Button disabled={busy} onClick={apply}>{busy ? <Loader2 className="animate-spin" /> : <Wand2 />} Áp dụng ({counts.remove} xóa, {counts.replace} thay)</Button>
            </div>
            {editor === "opencv" && counts.replace > 0 && <p className="text-[11px] text-amber-300">OpenCV thay chữ bằng phông cơ bản; dùng Gemini để chữ khớp kiểu gốc hơn.</p>}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
