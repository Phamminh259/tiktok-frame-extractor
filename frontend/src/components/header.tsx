"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Film, Settings, Sparkles } from "lucide-react";
import { api } from "@/lib/api";
import type { Health } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function Header() {
  const [health, setHealth] = useState<Health | null>(null);
  const [down, setDown] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => api.health().then((h) => { if (alive) { setHealth(h); setDown(false); } }).catch(() => alive && setDown(true));
    load();
    const t = setInterval(load, 20000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  return (
    <header className="sticky top-0 z-40 border-b bg-background/70 backdrop-blur-xl">
      <div className="container flex h-16 items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-3">
          <div className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-violet-500 to-sky-500 shadow-lg shadow-violet-500/30">
            <Film className="size-5 text-white" />
          </div>
          <div className="leading-tight">
            <p className="font-semibold"><span className="text-gradient">TikTok Frame Extractor</span></p>
            <p className="hidden text-xs text-muted-foreground sm:block">& Gemini Image Editor</p>
          </div>
        </Link>
        <div className="flex items-center gap-2">
          {down ? (
            <Badge tone="danger">Backend chưa chạy</Badge>
          ) : health ? (
            <>
              {!health.ffmpeg && <Badge tone="danger">Thiếu FFmpeg</Badge>}
              <Badge tone={health.gemini_configured ? "success" : "warning"}>
                <Sparkles /> Gemini: {health.gemini_configured ? "Đã cấu hình" : "Chưa có API Key"}
              </Badge>
            </>
          ) : (
            <Badge>Đang kiểm tra…</Badge>
          )}
          <Link href="/settings"><Button variant="ghost" size="icon" aria-label="Cài đặt"><Settings /></Button></Link>
        </div>
      </div>
    </header>
  );
}
