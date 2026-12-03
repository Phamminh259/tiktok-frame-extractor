import * as React from "react";
import { AlertTriangle, Info, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

const map = {
  error: { cls: "border-red-500/30 bg-red-500/10 text-red-200", Icon: XCircle },
  warning: { cls: "border-amber-500/30 bg-amber-500/10 text-amber-200", Icon: AlertTriangle },
  info: { cls: "border-sky-500/30 bg-sky-500/10 text-sky-200", Icon: Info },
};

export function Alert({ tone = "info", title, children, className }: { tone?: keyof typeof map; title: string; children?: React.ReactNode; className?: string }) {
  const { cls, Icon } = map[tone];
  return (
    <div className={cn("flex gap-3 rounded-xl border p-3.5 text-sm", cls, className)} role="alert">
      <Icon className="mt-0.5 size-4 shrink-0" />
      <div className="space-y-1">
        <p className="font-medium">{title}</p>
        {children && <div className="text-xs opacity-90">{children}</div>}
      </div>
    </div>
  );
}
