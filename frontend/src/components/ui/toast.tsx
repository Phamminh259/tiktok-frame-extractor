"use client";
import * as React from "react";
import { CheckCircle2, XCircle, Info } from "lucide-react";
import { cn } from "@/lib/utils";

type Toast = { id: number; tone: "success" | "error" | "info"; title: string; desc?: string };
const Ctx = React.createContext<(t: Omit<Toast, "id">) => void>(() => {});
export const useToast = () => React.useContext(Ctx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<Toast[]>([]);
  const push = React.useCallback((t: Omit<Toast, "id">) => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s, { ...t, id }]);
    setTimeout(() => setItems((s) => s.filter((x) => x.id !== id)), 5000);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 z-[60] flex w-[360px] max-w-[calc(100vw-2rem)] flex-col gap-2">
        {items.map((t) => {
          const Icon = t.tone === "success" ? CheckCircle2 : t.tone === "error" ? XCircle : Info;
          return (
            <div key={t.id} className={cn("flex gap-3 rounded-xl border bg-card p-3.5 text-sm shadow-2xl animate-fade-up",
              t.tone === "success" && "border-emerald-500/40", t.tone === "error" && "border-red-500/40")}>
              <Icon className={cn("mt-0.5 size-4 shrink-0", t.tone === "success" ? "text-emerald-400" : t.tone === "error" ? "text-red-400" : "text-sky-400")} />
              <div><p className="font-medium">{t.title}</p>{t.desc && <p className="mt-0.5 break-all text-xs text-muted-foreground">{t.desc}</p>}</div>
            </div>
          );
        })}
      </div>
    </Ctx.Provider>
  );
}
