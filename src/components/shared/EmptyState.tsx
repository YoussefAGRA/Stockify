import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  className?: string;
  variant?: "content" | "filtered";
  compact?: boolean;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
  className,
  variant = "content",
  compact = false,
}: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-4 text-center", compact ? "py-8" : "py-14", className)} data-empty-state={variant}>
      <div className={cn("mb-4 flex items-center justify-center rounded-full", variant === "filtered" ? "h-10 w-10 bg-muted" : "h-12 w-12 bg-primary-soft")}>
        <Icon className={cn(variant === "filtered" ? "h-5 w-5 text-muted-foreground" : "h-6 w-6 text-primary")} strokeWidth={1.75} aria-hidden="true" />
      </div>
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>
      {(actionLabel || secondaryActionLabel) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {actionLabel && onAction && (
            <Button onClick={onAction}>{actionLabel}</Button>
          )}
          {secondaryActionLabel && onSecondaryAction && (
            <Button variant="ghost" onClick={onSecondaryAction}>
              {secondaryActionLabel}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
