import * as React from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type KpiTone = "success" | "warning" | "danger" | "neutral";

interface KpiCardProps extends React.HTMLAttributes<HTMLDivElement> {
  label: React.ReactNode;
  value: React.ReactNode;
  helper?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  tone?: KpiTone;
  trend?: {
    direction: "up" | "down" | "neutral";
    value: React.ReactNode;
    label?: string;
  } | null;
}

const TONES: Record<KpiTone, { surface: string; accent: string; icon: string }> = {
  success: { surface: "bg-success-soft/55", accent: "bg-success", icon: "text-success" },
  warning: { surface: "bg-warning-soft/60", accent: "bg-warning", icon: "text-warning" },
  danger: { surface: "bg-destructive/5", accent: "bg-destructive", icon: "text-destructive" },
  neutral: { surface: "bg-primary-soft/50", accent: "bg-primary", icon: "text-primary" },
};

const TREND = {
  up: { icon: ArrowUpRight, className: "text-success" },
  down: { icon: ArrowDownRight, className: "text-destructive" },
  neutral: { icon: ArrowRight, className: "text-muted-foreground" },
};

export function KpiCard({ label, value, helper, icon: Icon, tone = "neutral", trend, className, ...props }: KpiCardProps) {
  const toneStyles = TONES[tone];
  const trendStyles = trend ? TREND[trend.direction] : null;
  const TrendIcon = trendStyles?.icon;

  return (
    <Card className={cn("relative overflow-hidden border-transparent", toneStyles.surface, className)} {...props}>
      <span className={cn("absolute inset-y-2 start-2 w-0.5 rounded-full", toneStyles.accent)} aria-hidden="true" />
      <div className="px-5 py-4 ps-6">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium text-muted-foreground">{label}</p>
          {Icon && <Icon className={cn("h-5 w-5 opacity-70", toneStyles.icon)} aria-hidden="true" />}
        </div>
        <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="font-mono text-2xl font-semibold leading-tight text-foreground sm:text-3xl">{value}</span>
          {trend && trendStyles && TrendIcon && (
            <span className={cn("inline-flex items-center gap-1 text-xs font-medium", trendStyles.className)} aria-label={trend.label}>
              <TrendIcon className="h-3.5 w-3.5" aria-hidden="true" />
              {trend.value}
            </span>
          )}
        </div>
        {helper && <p className="mt-1.5 text-xs text-muted-foreground">{helper}</p>}
      </div>
    </Card>
  );
}
