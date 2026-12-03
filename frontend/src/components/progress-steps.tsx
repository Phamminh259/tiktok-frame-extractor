import { Check, CircleDashed, Loader2, MinusCircle, XCircle, Activity, Hand } from "lucide-react";
import type { StepState } from "@/types";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const DEFAULT_STEPS: StepState[] = [
  "Đang kiểm tra URL", "Đang truy xuất video", "Đang trích xuất frame", "Đang phân tích ảnh bằng Gemini", "Đang chỉnh sửa ảnh", "Đang hoàn tất",
].map((label, i) => ({ key: String(i), label, state: "pending" }));

export function ProgressSteps({ steps }: { steps?: StepState[] }) {
  const list = steps?.length ? steps : DEFAULT_STEPS;
  const done = list.filter((s) => s.state === "done" || s.state === "skipped").length;
  return (
    <Card>
      <CardHeader>
        <CardTitle><Activity /> Xử lý</CardTitle>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary">
          <div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-sky-400 transition-all duration-500" style={{ width: `${(done / list.length) * 100}%` }} />
        </div>
      </CardHeader>
      <CardContent>
        <ol className="space-y-2">
          {list.map((s, i) => (
            <li key={s.key} className={cn("flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm transition-colors", s.state === "active" && "bg-violet-500/10", s.state === "waiting" && "bg-amber-500/10")}>
              <span className="grid size-6 place-items-center">
                {s.state === "done" && <Check className="size-4 text-emerald-400" />}
                {s.state === "active" && <Loader2 className="size-4 animate-spin text-violet-400" />}
                {s.state === "error" && <XCircle className="size-4 text-red-400" />}
                {s.state === "waiting" && <Hand className="size-4 text-amber-300" />}
                {s.state === "skipped" && <MinusCircle className="size-4 text-muted-foreground" />}
                {s.state === "pending" && <CircleDashed className="size-4 text-muted-foreground/50" />}
              </span>
              <span className={cn("flex-1", s.state === "pending" && "text-muted-foreground")}>{i + 1}. {s.label}</span>
              {s.detail && <span className="max-w-[45%] truncate text-xs text-muted-foreground" title={s.detail}>{s.detail}</span>}
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
