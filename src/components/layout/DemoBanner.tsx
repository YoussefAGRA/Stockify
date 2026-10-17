import { useState } from "react";
import { useDemo } from "@/hooks/useDemo";
import { useRole } from "@/hooks/useRole";
import { X, ChevronDown } from "lucide-react";
import type { UserRoleType } from "@/lib/roles";
import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const roles: { value: UserRoleType; labelKey: string }[] = [
  { value: "admin", labelKey: "admin" },
  { value: "manager", labelKey: "manager" },
  { value: "requestor", labelKey: "requestor" },
];

export function DemoBanner() {
  const { t } = useTranslation("common");
  const { isDemo } = useDemo();
  const { role, setDemoRole } = useRole();
  const [dismissed, setDismissed] = useState(false);

  if (!isDemo || dismissed) return null;

  const currentLabel = t(`navigation.${roles.find((r) => r.value === role)?.labelKey ?? "admin"}`);

  return (
    <div className="sticky top-0 z-50 flex h-10 w-full items-center justify-between bg-primary px-3 text-sm font-medium text-primary-foreground">
      {/* Spacer for symmetry */}
      <div className="w-8 shrink-0" />

      {/* Centred content */}
      <div className="flex items-center gap-1.5">
        <span className="hidden sm:inline">{t("navigation.exploringAs")}</span>
        <span className="sm:hidden">{t("navigation.as")}</span>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-md border border-primary-foreground/25 bg-primary-foreground/15 px-2 py-0.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-foreground/25"
            >
              {currentLabel}
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="center" className="min-w-[120px]">
            {roles.map((r) => (
              <DropdownMenuItem
                key={r.value}
                onClick={() => setDemoRole(r.value)}
                className={role === r.value ? "font-semibold" : ""}
              >
                {t(`navigation.${r.labelKey}`)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <span className="hidden sm:inline text-primary-foreground/70">
          · {t("navigation.dataResets")}
        </span>
      </div>

      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="w-8 shrink-0 flex items-center justify-center rounded p-0.5 transition-colors hover:bg-primary-foreground/20"
        aria-label={t("navigation.dismissDemoBanner")}
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
