"use client";
import * as React from "react";
import { X } from "lucide-react";

export function Dialog({ open, onClose, children, title }: { open: boolean; onClose: () => void; children: React.ReactNode; title?: string }) {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-in fade-in" onClick={onClose} role="dialog" aria-modal="true">
      <div className="relative max-h-full w-full max-w-6xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-center justify-between text-sm text-muted-foreground">
          <span>{title}</span>
          <button onClick={onClose} className="rounded-md p-1.5 hover:bg-white/10" aria-label="Đóng"><X className="size-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
