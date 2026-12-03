"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Gauge, KeyRound, Loader2, PlugZap, Save, Server, Trash2 } from "lucide-react";
import type { Health, PublicSettings } from "@/types";
import { api, errorText } from "@/lib/api";
import { Header } from "@/components/header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";

export default function SettingsPage() {
  const toast = useToast();
  const [s, setS] = useState<PublicSettings | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [loadErr, setLoadErr] = useState<{ message: string; hint?: string | null } | null>(null);
  const [key, setKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState<"" | "save" | "test" | "conn">("");
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string; hint?: string | null } | null>(null);

  const load = async () => {
    try {
      const [st, h] = await Promise.all([api.settings(), api.health()]);
      setS(st);
      setHealth(h);
      setLoadErr(null);
    } catch (e) {
      setLoadErr(errorText(e));
    }
  };
  useEffect(() => { load(); }, []);

  const save = async () => {
    if (!s) return;
    if (key && !/^[A-Za-z0-9_\-]{20,200}$/.test(key.trim())) return toast({ tone: "error", title: "API Key không đúng định dạng" });
    setBusy("save");
    try {
      const next = await api.saveSettings({
        ...(key.trim() ? { api_key: key.trim() } : {}),
        analysis_model: s.analysis_model, edit_model: s.edit_model, timeout_seconds: s.timeout_seconds,
        max_calls_per_minute: s.max_calls_per_minute, max_calls_per_day: s.max_calls_per_day,
      });
      setS(next);
      setKey("");
      toast({ tone: "success", title: "Đã lưu cài đặt", desc: "API Key được lưu ở backend, không lưu trong trình duyệt." });
    } catch (e) {
      const t = errorText(e);
      toast({ tone: "error", title: t.message, desc: t.hint || undefined });
    } finally {
      setBusy("");
    }
  };

  const test = async (useTyped: boolean) => {
    setBusy(useTyped ? "test" : "conn");
    setTestResult(null);
    try {
      const r = await api.testKey(useTyped ? key.trim() : undefined);
      setTestResult({ ok: true, text: `Kết nối thành công với ${r.model_version}.` });
    } catch (e) {
      const t = errorText(e);
      setTestResult({ ok: false, text: t.message, hint: t.hint });
    } finally {
      setBusy("");
    }
  };

  const clearKey = async () => {
    if (!confirm("Xóa API Key đã lưu ở backend?")) return;
    try { setS(await api.saveSettings({ clear_api_key: true })); toast({ tone: "info", title: "Đã xóa API Key đã lưu" }); }
    catch (e) { toast({ tone: "error", title: errorText(e).message }); }
  };

  const num = (k: "timeout_seconds" | "max_calls_per_minute" | "max_calls_per_day", v: string, min: number, max: number) =>
    s && setS({ ...s, [k]: Math.max(min, Math.min(max, parseInt(v, 10) || min)) });

  return (
    <>
      <Header />
      <main className="container max-w-3xl space-y-5 py-6">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Quay lại</Link>
        <h1 className="text-2xl font-semibold">Cài đặt</h1>
        {loadErr && <Alert tone="error" title={loadErr.message}>{loadErr.hint}</Alert>}

        {health && (
          <Card>
            <CardHeader><CardTitle><Server /> Trạng thái hệ thống</CardTitle></CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Badge tone={health.ffmpeg ? "success" : "danger"}>FFmpeg {health.ffmpeg ? "OK" : "chưa cài"}</Badge>
              <Badge tone={health.ffprobe ? "success" : "warning"}>FFprobe {health.ffprobe ? "OK" : "chưa cài"}</Badge>
              <Badge tone={health.yt_dlp ? "success" : "danger"}>yt-dlp {health.yt_dlp || "chưa cài"}</Badge>
              <Badge tone={health.gemini_configured ? "success" : "warning"}>Gemini {health.gemini_configured ? "đã cấu hình" : "chưa có key"}</Badge>
            </CardContent>
          </Card>
        )}

        {s && (
          <>
            <Card>
              <CardHeader>
                <CardTitle><KeyRound /> Gemini API Key</CardTitle>
                <CardDescription>Key được gửi một lần tới backend và lưu tại <code>backend/data/settings.json</code>. Trình duyệt không bao giờ nhận lại key.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  Hiện tại: {s.has_api_key ? <><code className="rounded bg-secondary px-2 py-0.5">{s.api_key_masked}</code><Badge tone="info">{s.api_key_source === "env" ? "từ file .env" : "nhập trên giao diện"}</Badge></> : <Badge tone="warning">Chưa có</Badge>}
                  {s.api_key_source === "settings" && <Button size="sm" variant="ghost" onClick={clearKey}><Trash2 /> Xóa</Button>}
                </div>
                <div className="relative">
                  <Input type={showKey ? "text" : "password"} autoComplete="off" spellCheck={false} placeholder="Dán API Key mới (AIza…)" value={key} onChange={(e) => setKey(e.target.value)} className="pr-10" />
                  <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted-foreground" onClick={() => setShowKey(!showKey)} aria-label="Hiện/ẩn key">{showKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" disabled={!key.trim() || !!busy} onClick={() => test(true)}>{busy === "test" ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Kiểm tra API Key</Button>
                  <Button variant="secondary" disabled={!s.has_api_key || !!busy} onClick={() => test(false)}>{busy === "conn" ? <Loader2 className="animate-spin" /> : <PlugZap />} Kiểm tra kết nối</Button>
                </div>
                {testResult && <Alert tone={testResult.ok ? "info" : "error"} title={testResult.text}>{testResult.hint}</Alert>}
                <p className="text-xs text-muted-foreground">Lấy key miễn phí tại aistudio.google.com/apikey.</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle><Gauge /> Model & giới hạn</CardTitle></CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Model phân tích ảnh</Label>
                  <Select value={s.analysis_model} onValueChange={(v) => setS({ ...s, analysis_model: v })}
                    options={Array.from(new Set([s.analysis_model, ...s.available_analysis_models])).map((m) => ({ value: m, label: m }))} />
                </div>
                <div className="space-y-1.5">
                  <Label>Model chỉnh sửa ảnh</Label>
                  <Select value={s.edit_model} onValueChange={(v) => setS({ ...s, edit_model: v })}
                    options={Array.from(new Set([s.edit_model, ...s.available_edit_models])).map((m) => ({ value: m, label: m }))} />
                </div>
                <div className="space-y-1.5">
                  <Label>Timeout mỗi lần gọi (giây)</Label>
                  <Input type="number" min={10} max={600} value={s.timeout_seconds} onChange={(e) => num("timeout_seconds", e.target.value, 10, 600)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Giới hạn gọi / phút</Label>
                  <Input type="number" min={1} max={1000} value={s.max_calls_per_minute} onChange={(e) => num("max_calls_per_minute", e.target.value, 1, 1000)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Giới hạn gọi / ngày</Label>
                  <Input type="number" min={1} max={100000} value={s.max_calls_per_day} onChange={(e) => num("max_calls_per_day", e.target.value, 1, 100000)} />
                </div>
                <div className="space-y-1.5 text-sm">
                  <Label>Đã dùng</Label>
                  <p className="text-muted-foreground">{s.usage.last_minute} lần/phút · {s.usage.last_24h} lần/24h</p>
                </div>
              </CardContent>
            </Card>

            <Button size="lg" className="w-full" disabled={!!busy} onClick={save}>{busy === "save" ? <Loader2 className="animate-spin" /> : <Save />} Lưu cài đặt</Button>
          </>
        )}
      </main>
    </>
  );
}
