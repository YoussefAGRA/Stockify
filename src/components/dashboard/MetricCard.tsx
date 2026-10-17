import type * as React from "react";
import { KpiCard, type KpiTone } from "@/components/ui/kpi-card";

type AccentColor = "healthy" | "warning" | "danger" | "neutral";

interface MetricCardProps {
  label: string;
  value: number;
  helper?: React.ReactNode;
  trend?: { direction: "up" | "down"; percentage: number } | null;
  accentColor?: AccentColor;
  icon?: React.ComponentType<{ className?: string }>;
}

const TONE_MAP: Record<AccentColor, KpiTone> = {
  healthy: "success",
  warning: "warning",
  danger: "danger",
  neutral: "neutral",
};

export function MetricCard({ label, value, helper, trend, accentColor = "neutral", icon }: MetricCardProps) {
  return (
    <KpiCard
      label={label}
      value={value.toLocaleString()}
      helper={helper}
      icon={icon}
      tone={TONE_MAP[accentColor]}
      trend={trend ? {
        direction: trend.direction,
        value: `${trend.percentage}%`,
        label: `${trend.direction} ${trend.percentage}%`,
      } : null}
    />
  );
}
