import { useState } from "react";
import {
  LayoutDashboard,
  Package,
  ArrowLeftRight,
  Truck,
  ClipboardList,
  Inbox,
  MapPin,
  BarChart3,
  Sparkles,
  Settings,
  ChevronRight,
  HelpCircle,
} from "lucide-react";
import { Link, useLocation } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { useRole } from "@/hooks/useRole";
import type { RolePermissions } from "@/lib/roles";

interface NavItem {
  labelKey: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  permKey?: keyof RolePermissions;
}

interface NavGroup {
  labelKey: string;
  items: NavItem[];
  permKey?: keyof RolePermissions;
}

const navGroups: NavGroup[] = [
  {
    labelKey: "operations",
    items: [
      { labelKey: "dashboard", href: "/app/dashboard", icon: LayoutDashboard },
      { labelKey: "catalog", href: "/app/catalog", icon: Package },
      { labelKey: "movements", href: "/app/movements", icon: ArrowLeftRight, permKey: "canLogMovements" },
      { labelKey: "locations", href: "/app/locations", icon: MapPin },
    ],
  },
  {
    labelKey: "procurement",
    permKey: "canManagePOs",
    items: [
      { labelKey: "suppliers", href: "/app/suppliers", icon: Truck },
      { labelKey: "purchaseOrders", href: "/app/purchase-orders", icon: ClipboardList },
    ],
  },
  {
    labelKey: "intelligence",
    permKey: "canViewAnalytics",
    items: [
      { labelKey: "analytics", href: "/app/analytics", icon: BarChart3 },
      { labelKey: "aiInsights", href: "/app/ai-insights", icon: Sparkles },
    ],
  },
  {
    labelKey: "admin",
    permKey: "canAccessSettings",
    items: [
      { labelKey: "settings", href: "/app/settings", icon: Settings },
    ],
  },
];

const standaloneLinks: NavItem[] = [
  { labelKey: "requests", href: "/app/requests", icon: Inbox },
  { labelKey: "help", href: "/app/help", icon: HelpCircle },
];

interface SidebarProps {
  onNavigate?: () => void;
}

export function Sidebar({ onNavigate }: SidebarProps) {
  const { t } = useTranslation("common");
  const location = useLocation();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const { permissions } = useRole();

  const toggleGroup = (label: string) => {
    setCollapsed((prev) => ({ ...prev, [label]: !prev[label] }));
  };

  const isActive = (href: string) => location.pathname === href || location.pathname.startsWith(`${href}/`);

  const visibleGroups = navGroups
    .filter((g) => !g.permKey || permissions[g.permKey])
    .map((g) => ({
      ...g,
      items: g.items.filter((i) => !i.permKey || permissions[i.permKey]),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <nav data-tour="sidebar" className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-14 items-center gap-2 px-5">
        <Package className="h-5 w-5 text-sidebar-primary" />
        <span className="text-lg font-semibold tracking-tight text-sidebar-primary-foreground">Stockify</span>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-2">
        {visibleGroups.map((group, idx) => {
          const isCollapsed = collapsed[group.labelKey] ?? false;
          return (
            <div key={group.labelKey}>
              {idx > 0 && <div className="mx-2 my-2 border-t border-sidebar-border" />}
              <button
                type="button"
                onClick={() => toggleGroup(group.labelKey)}
                className="flex w-full items-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold uppercase tracking-wider text-sidebar-foreground/55 transition-colors hover:text-sidebar-foreground/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
                aria-expanded={!isCollapsed}
              >
                <ChevronRight className={cn("h-3 w-3 transition-transform duration-150", !isCollapsed && "rotate-90")} />
                {t(`navigation.${group.labelKey}`)}
              </button>

              {!isCollapsed && (
                <div className="mt-0.5 space-y-0.5">
                  {group.items.map((item) => (
                    <Link
                      key={item.href}
                      to={item.href}
                      onClick={onNavigate}
                      aria-current={isActive(item.href) ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
                        isActive(item.href)
                          ? "bg-sidebar-accent font-medium text-sidebar-primary-foreground"
                          : "text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                      )}
                    >
                      <item.icon className="h-4 w-4 shrink-0" />
                      {t(`navigation.${item.labelKey}`)}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          );
        })}

        <div className="mx-2 my-2 border-t border-sidebar-border" />
        <div className="space-y-0.5">
          {standaloneLinks.map((item) => (
            <Link
              key={item.href}
              to={item.href}
              onClick={onNavigate}
              aria-current={isActive(item.href) ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
                isActive(item.href)
                  ? "bg-sidebar-accent font-medium text-sidebar-primary-foreground"
                  : "text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
              )}
            >
              <item.icon className="h-4 w-4 shrink-0" />
              {t(`navigation.${item.labelKey}`)}
            </Link>
          ))}
        </div>
      </div>
    </nav>
  );
}
