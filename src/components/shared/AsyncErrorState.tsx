import { AlertCircle, RefreshCw } from "lucide-react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface AsyncErrorStateProps {
  error?: Error | null;
  onRetry?: () => void;
  compact?: boolean;
  className?: string;
  title?: string;
  description?: string;
}

export function AsyncErrorState({ error, onRetry, compact = false, className, title, description }: AsyncErrorStateProps) {
  const { t } = useTranslation("common");
  const safeTitle = title ?? t("ui.loadErrorTitle");
  const safeDescription = description ?? t("ui.loadErrorDescription");

  useEffect(() => {
    if (import.meta.env.DEV && error) console.error("[AsyncErrorState]", error);
  }, [error]);

  if (compact) {
    return (
      <div className={cn("flex items-center gap-2 rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-foreground", className)} role="alert">
        <AlertCircle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
        <span className="min-w-0 flex-1">{safeTitle}</span>
        {onRetry && <Button onClick={onRetry} variant="ghost" size="sm" className="shrink-0">{t("ui.retry")}</Button>}
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col items-center justify-center px-4 py-12 text-center", className)} role="alert">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10">
        <AlertCircle className="h-6 w-6 text-destructive" strokeWidth={1.75} aria-hidden="true" />
      </div>
      <h3 className="text-base font-semibold text-foreground">{safeTitle}</h3>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{safeDescription}</p>
      {onRetry && (
        <Button size="sm" className="mt-4" onClick={onRetry}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          {t("ui.retry")}
        </Button>
      )}
    </div>
  );
}

export { AsyncErrorState as ErrorState };
