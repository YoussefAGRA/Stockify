import * as React from "react";
import { LoaderCircle, Search, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface SearchInputProps extends Omit<React.ComponentProps<typeof Input>, "type"> {
  loading?: boolean;
  onClear?: () => void;
  containerClassName?: string;
}

export const SearchInput = React.forwardRef<HTMLInputElement, SearchInputProps>(
  ({ className, containerClassName, loading = false, onClear, value, defaultValue, ...props }, ref) => {
    const { t } = useTranslation("common");
    const hasValue = String(value ?? defaultValue ?? "").length > 0;

    return (
      <div className={cn("relative w-full", containerClassName)}>
        <Search
          className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          ref={ref}
          type="search"
          value={value}
          defaultValue={defaultValue}
          className={cn("ps-9 pe-9 [&::-webkit-search-cancel-button]:hidden", className)}
          {...props}
        />
        <div className="absolute end-1 top-1/2 -translate-y-1/2">
          {loading ? (
            <LoaderCircle className="me-2 h-4 w-4 animate-spin text-muted-foreground motion-reduce:animate-none" aria-label={t("ui.searching")} />
          ) : hasValue && onClear ? (
            <IconButton
              type="button"
              size="sm"
              variant="ghost"
              label={t("ui.clearSearch")}
              onClick={onClear}
              className="h-7 w-7"
            >
              <X className="h-3.5 w-3.5" />
            </IconButton>
          ) : null}
        </div>
      </div>
    );
  },
);

SearchInput.displayName = "SearchInput";
