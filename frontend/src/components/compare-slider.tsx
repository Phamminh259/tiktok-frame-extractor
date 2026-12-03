"use client";
import { useCallback, useRef, useState } from "react";
import { MoveHorizontal } from "lucide-react";

/** So sánh Before/After bằng thanh kéo (chuột, cảm ứng, bàn phím). */
export function CompareSlider({ before, after, className = "" }: { before: string; after: string; className?: string }) {
  const [pos, setPos] = useState(50);
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const move = useCallback((clientX: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    setPos(Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100)));
  }, []);

  return (
    <div
      ref={ref}
      className={`checker relative select-none overflow-hidden rounded-xl ${className}`}
      onPointerDown={(e) => { dragging.current = true; (e.target as Element).setPointerCapture?.(e.pointerId); move(e.clientX); }}
      onPointerMove={(e) => dragging.current && move(e.clientX)}
      onPointerUp={() => (dragging.current = false)}
      onKeyDown={(e) => { if (e.key === "ArrowLeft") setPos((p) => Math.max(0, p - 2)); if (e.key === "ArrowRight") setPos((p) => Math.min(100, p + 2)); }}
      tabIndex={0}
      role="slider"
      aria-valuenow={Math.round(pos)}
      aria-label="So sánh trước và sau"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={after} alt="Sau xử lý" className="block h-auto max-h-[70vh] w-full object-contain" draggable={false} />
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={before} alt="Ảnh gốc" className="block h-auto max-h-[70vh] w-full object-contain" draggable={false} />
      </div>
      <div className="pointer-events-none absolute inset-y-0" style={{ left: `${pos}%` }}>
        <div className="absolute inset-y-0 -ml-px w-0.5 bg-white/90 shadow-[0_0_12px_rgba(0,0,0,.6)]" />
        <div className="absolute top-1/2 -ml-4 -mt-4 grid size-8 place-items-center rounded-full bg-white text-black shadow-lg">
          <MoveHorizontal className="size-4" />
        </div>
      </div>
      <span className="absolute left-2 top-2 rounded-md bg-black/60 px-2 py-0.5 text-xs">Trước</span>
      <span className="absolute right-2 top-2 rounded-md bg-violet-600/80 px-2 py-0.5 text-xs">Sau</span>
    </div>
  );
}
