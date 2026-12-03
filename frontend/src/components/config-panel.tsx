"use client";
import { ImagePlus, ShieldCheck, SlidersHorizontal, X } from "lucide-react";
import type { ProcessOptions } from "@/types";
import { fileToDataUrl } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";

type Opts = Omit<ProcessOptions, "url">;

export function ConfigPanel({ value, onChange, disabled }: { value: Opts; onChange: (v: Opts) => void; disabled?: boolean }) {
  const toast = useToast();
  const set = <K extends keyof Opts>(k: K, v: Opts[K]) => onChange({ ...value, [k]: v });
  const editing = value.gemini_mode === "analyze_edit";

  const onLogo = async (f?: File) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) return toast({ tone: "error", title: "File logo phải là ảnh" });
    if (f.size > 3 * 1024 * 1024) return toast({ tone: "error", title: "Ảnh logo tối đa 3 MB" });
    set("owned_logo", await fileToDataUrl(f));
  };

  return (
    <Card>
      <CardHeader><CardTitle><SlidersHorizontal /> Cấu hình</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="ts">Thời điểm (giây)</Label>
            <Input id="ts" type="number" min={0} max={600} step={0.1} value={value.timestamp} disabled={disabled}
              onChange={(e) => set("timestamp", Math.max(0, Math.min(600, Number(e.target.value) || 0)))} />
          </div>
          <div className="space-y-1.5">
            <Label>Định dạng</Label>
            <Select value={value.format} disabled={disabled} onValueChange={(v) => set("format", v as Opts["format"])}
              options={[{ value: "jpg", label: "JPG" }, { value: "png", label: "PNG (không mất dữ liệu)" }, { value: "webp", label: "WebP" }]} />
          </div>
        </div>
        <div className="space-y-1.5">
          <div className="flex justify-between"><Label htmlFor="q">Chất lượng ảnh</Label><span className="text-xs text-muted-foreground">{value.format === "png" ? "PNG luôn tối đa" : value.quality}</span></div>
          <input id="q" type="range" min={60} max={100} value={value.quality} disabled={disabled || value.format === "png"}
            onChange={(e) => set("quality", Number(e.target.value))} className="w-full accent-violet-500" />
        </div>
        <div className="space-y-1.5">
          <Label>Chế độ xử lý Gemini</Label>
          <Select value={value.gemini_mode} disabled={disabled} onValueChange={(v) => set("gemini_mode", v as Opts["gemini_mode"])}
            options={[
              { value: "analyze_edit", label: "Phân tích + chỉnh sửa logo" },
              { value: "analyze", label: "Chỉ phân tích ảnh" },
              { value: "off", label: "Tắt Gemini (chỉ trích xuất frame)" },
            ]} />
        </div>
        {editing && (
          <div className="space-y-1.5">
            <Label>Engine chỉnh sửa</Label>
            <Select value={value.editor} disabled={disabled} onValueChange={(v) => set("editor", v as Opts["editor"])}
              options={[
                { value: "auto", label: "Tự động (Gemini → dự phòng OpenCV)" },
                { value: "gemini", label: "Chỉ Gemini" },
                { value: "opencv", label: "OpenCV inpainting (offline)" },
              ]} />
          </div>
        )}

        {value.gemini_mode !== "off" && (
          <div className="space-y-3 rounded-xl border border-violet-500/20 bg-violet-500/5 p-3.5">
            <Label className="flex items-center gap-2"><ShieldCheck className="size-4 text-violet-400" /> Nhận diện chữ, logo kênh, vật thể</Label>
            <p className="text-xs text-muted-foreground">Sau khi phân tích, bạn chọn Giữ / Xóa / Thay thế cho từng vùng (có thể vẽ thêm vùng thủ công).</p>
            <Input placeholder='Mô tả logo/chữ cần chú ý, vd: "chữ MYSHOP màu trắng góc trên trái"' value={value.logo_description}
              maxLength={300} disabled={disabled} onChange={(e) => set("logo_description", e.target.value)} />
            <div className="flex items-center gap-2">
              {value.owned_logo ? (
                <div className="flex items-center gap-2 rounded-lg border bg-background/50 p-1.5 pr-2 text-xs">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={value.owned_logo} alt="logo mẫu" className="size-8 rounded object-contain" />
                  Ảnh logo mẫu
                  <button onClick={() => set("owned_logo", null)} aria-label="Bỏ logo mẫu"><X className="size-3.5" /></button>
                </div>
              ) : (
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground hover:bg-secondary">
                  <ImagePlus className="size-4" /> Tải ảnh logo mẫu (tùy chọn)
                  <input type="file" accept="image/*" className="hidden" disabled={disabled} onChange={(e) => onLogo(e.target.files?.[0])} />
                </label>
              )}
            </div>
            {editing && (
              <>
                <label className="flex items-start gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" className="mt-0.5 accent-violet-500" checked={value.rights_confirmed} disabled={disabled}
                    onChange={(e) => set("rights_confirmed", e.target.checked)} />
                  Tôi xác nhận có quyền chỉnh sửa nội dung video này. (Nhãn công bố AI luôn được giữ nguyên.)
                </label>
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor="auto-apply" className="text-xs font-normal text-muted-foreground">Tự động xóa logo kênh khớp mô tả (bỏ qua bước duyệt)</Label>
                  <Switch id="auto-apply" checked={value.auto_apply} disabled={disabled || !value.rights_confirmed} onCheckedChange={(v) => set("auto_apply", v)} />
                </div>
              </>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
