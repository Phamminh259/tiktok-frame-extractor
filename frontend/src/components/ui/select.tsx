import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "onChange"> {
  options: { value: string; label: string }[];
  onValueChange?: (v: string) => void;
}

export function Select({ className, options, onValueChange, ...p }: SelectProps) {
  return (
    <div className="relative">
      <select
        className={cn("h-10 w-full appearance-none rounded-lg border border-input bg-background/60 pl-3 pr-9 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50", className)}
        onChange={(e) => onValueChange?.(e.target.value)}
        {...p}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} className="bg-card">{o.label}</option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
    </div>
  );
}
