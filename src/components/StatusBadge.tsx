import type * as React from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type BadgeStatus =
  | "in-stock" | "low-stock" | "out-of-stock"
  | "active" | "inactive" | "discontinued" | "archived"
  | "draft" | "pending" | "submitted" | "approved" | "rejected"
  | "ordered" | "partial" | "received" | "cancelled";

type StatusTone = "success" | "warning" | "danger" | "info" | "neutral";

const STATUS_CONFIG: Record<BadgeStatus, { translationKey: string; tone: StatusTone }> = {
  "in-stock": { translationKey: "status.inStock", tone: "success" },
  "low-stock": { translationKey: "status.lowStock", tone: "warning" },
  "out-of-stock": { translationKey: "status.outOfStock", tone: "danger" },
  active: { translationKey: "status.active", tone: "success" },
  inactive: { translationKey: "status.inactive", tone: "neutral" },
  discontinued: { translationKey: "status.discontinued", tone: "neutral" },
  archived: { translationKey: "status.archived", tone: "neutral" },
  draft: { translationKey: "status.draft", tone: "neutral" },
  pending: { translationKey: "status.pending", tone: "warning" },
  submitted: { translationKey: "status.submitted", tone: "info" },
  approved: { translationKey: "status.approved", tone: "success" },
  rejected: { translationKey: "status.rejected", tone: "danger" },
  ordered: { translationKey: "status.ordered", tone: "info" },
  partial: { translationKey: "status.partial", tone: "warning" },
  received: { translationKey: "status.received", tone: "success" },
  cancelled: { translationKey: "status.cancelled", tone: "neutral" },
};

const TONE_CLASSES: Record<StatusTone, { badge: string; dot: string }> = {
  success: { badge: "border-success/20 bg-success-soft text-foreground", dot: "bg-success" },
  warning: { badge: "border-warning/25 bg-warning-soft text-foreground", dot: "bg-warning" },
  danger: { badge: "border-destructive/20 bg-destructive/5 text-foreground", dot: "bg-destructive" },
  info: { badge: "border-info/20 bg-info-soft text-foreground", dot: "bg-info" },
  neutral: { badge: "border-border bg-muted text-muted-foreground", dot: "bg-muted-foreground" },
};

interface StatusBadgeProps {
  status: BadgeStatus;
  label?: React.ReactNode;
  className?: string;
}

export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  const { t } = useTranslation("common");
  const config = STATUS_CONFIG[status];
  const tone = TONE_CLASSES[config.tone];

  return (
    <Badge variant="outline" className={cn("gap-1.5 rounded-full px-2 py-0.5 font-medium", tone.badge, className)}>
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", tone.dot)} aria-hidden="true" />
      <span>{label ?? t(config.translationKey)}</span>
    </Badge>
  );
}
