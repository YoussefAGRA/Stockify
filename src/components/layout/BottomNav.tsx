import { Link, useLocation } from "@tanstack/react-router";
import { LayoutDashboard, Package, ArrowLeftRight, ClipboardList, MoreHorizontal } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { canAccessRoute } from "@/lib/route-guard";
import { useRole } from "@/hooks/useRole";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Sidebar } from "./Sidebar";

const NAV_ITEMS = [
  { labelKey: "dashboard", href: "/app/dashboard", icon: LayoutDashboard },
  { labelKey: "catalog", href: "/app/catalog", icon: Package },
  { labelKey: "movements", href: "/app/movements", icon: ArrowLeftRight },
  { labelKey: "orders", href: "/app/purchase-orders", icon: ClipboardList },
] as const;

export function BottomNav() {
  const { t } = useTranslation("common");
  const location = useLocation();
  const { role } = useRole();
  const [moreOpen, setMoreOpen] = useState(false);

  const isActive = (href: string) => location.pathname === href;
  const visibleItems = NAV_ITEMS.filter((item) => canAccessRoute(item.href, role));

  return (
    <>
      <nav className="fixed bottom-0 left-0 right-0 z-40 flex h-14 items-stretch border-t border-border bg-card md:hidden">
        {visibleItems.map((item) => (
          <Link
            key={item.href}
            to={item.href}
            aria-current={isActive(item.href) ? "page" : undefined}
            className={cn(
              "flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              isActive(item.href) ? "text-primary font-semibold" : "text-muted-foreground"
            )}
          >
            <item.icon className="h-5 w-5" />
            {t(`navigation.${item.labelKey}`)}
          </Link>
        ))}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className="flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 text-xs text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <MoreHorizontal className="h-5 w-5" />
          {t("navigation.more")}
        </button>
      </nav>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="max-h-[70vh] p-0" aria-describedby={undefined}>
          <SheetTitle className="sr-only">{t("navigation.moreNavigation")}</SheetTitle>
          <Sidebar onNavigate={() => setMoreOpen(false)} />
        </SheetContent>
      </Sheet>
    </>
  );
}
