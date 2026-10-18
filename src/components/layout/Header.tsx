import { useState, useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import {
  Search,
  Plus,
  Menu,
  User,
  LogOut,
  Settings,
  ChevronDown,
  ScanBarcode,
  Building2,
  Check,
} from "lucide-react";
import { toast } from "sonner";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { NotificationPreferences } from "@/components/notifications/NotificationPreferences";
import { IconButton } from "@/components/ui/icon-button";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sidebar } from "./Sidebar";
import { QuickEntryMode } from "@/components/data/QuickEntryMode";
import { CommandPalette } from "@/components/command/CommandPalette";
import { NotificationCenter } from "@/components/notifications/NotificationCenter";
import { useDemo } from "@/hooks/useDemo";
import { useAuth } from "@/hooks/useAuth";
import { useOrganization } from "@/hooks/useOrganization";
import { useRole } from "@/hooks/useRole";
import { PermissionGate } from "@/hooks/usePermissions";

const ROLE_BADGE_STYLES: Record<string, string> = {
  admin: "bg-primary/15 text-primary border-primary/20",
  manager: "bg-secondary/15 text-secondary-foreground border-secondary/20",
  requestor: "bg-muted text-muted-foreground border-border",
};

export function Header() {
  const { t, i18n } = useTranslation("common");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickEntryOpen, setQuickEntryOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [switchingOrgId, setSwitchingOrgId] = useState<string | null>(null);

  const { isDemo, exitDemoMode } = useDemo();
  const { user, signOut } = useAuth();
  const {
    memberships,
    activeOrganization,
    activeOrganizationId,
    switchOrganization,
  } = useOrganization();
  const { role } = useRole();
  const navigate = useNavigate();

  const displayName = isDemo
    ? t("navigation.demoAdmin")
    : String(user?.user_metadata?.full_name ?? user?.email ?? t("navigation.userMenu"));

  const handleExit = async () => {
    exitDemoMode();
    await navigate({ to: "/", replace: true });
  };

  const handleSignOut = async () => {
    await signOut();
    navigate({ to: "/", replace: true });
  };

  const handleSwitchOrganization = async (orgId: string, orgName: string) => {
    if (orgId === activeOrganizationId || switchingOrgId) return;
    setSwitchingOrgId(orgId);
    try {
      await switchOrganization(orgId);
      toast.success(t("navigation.organizationSwitched", { name: orgName }));
    } catch {
      toast.error(t("navigation.organizationSwitchFailed"));
    } finally {
      setSwitchingOrgId(null);
    }
  };

  // CMD+K / Ctrl+K shortcut
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  return (
    <header className="flex h-16 items-center gap-3 border-b border-border bg-card px-4 shadow-sm md:px-8">
      <IconButton
        variant="ghost"
        className="md:hidden"
        onClick={() => setMobileOpen(true)}
        label={t("navigation.openMenu")}
      >
        <Menu className="h-5 w-5" />
      </IconButton>

      <button
        data-tour="search"
        type="button"
        onClick={() => setPaletteOpen(true)}
        className="flex h-9 flex-1 items-center gap-2 rounded-md border border-input bg-card px-3 text-sm text-muted-foreground transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:max-w-sm"
      >
        <Search className="h-4 w-4 shrink-0" />
        <span>{t("navigation.search")}</span>
        <kbd className="ms-auto hidden rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs md:inline-block">
          ⌘K
        </kbd>
      </button>

      {activeOrganization && (
        <div className="ms-auto flex items-center">
          {memberships.length > 1 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  data-testid="org-switcher"
                  aria-label={t("navigation.switchOrganization")}
                  disabled={Boolean(switchingOrgId)}
                  className="flex h-9 items-center gap-2 rounded-md border border-border bg-muted/40 px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Building2 className="h-3.5 w-3.5 shrink-0 text-primary" />
                  <span className="max-w-[140px] truncate">
                    {activeOrganization.name}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                  {t("navigation.switchOrganization")}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {memberships.map((m) => {
                  const org = m.organization;
                  if (!org) return null;
                  const isCurrent = org.id === activeOrganizationId;
                  return (
                    <DropdownMenuItem
                      key={org.id}
                      data-testid={`org-switch-option-${org.slug || org.id}`}
                      onClick={() => handleSwitchOrganization(org.id, org.name)}
                      className="flex items-center justify-between gap-2"
                    >
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-medium">
                          {org.name}
                        </span>
                        <span className="text-[11px] uppercase text-muted-foreground">
                          {t(`navigation.${m.role}`)}
                        </span>
                      </div>
                      {isCurrent && (
                        <Check className="h-4 w-4 shrink-0 text-primary" />
                      )}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <div
              data-testid="active-org-badge"
              className="hidden h-9 items-center gap-1.5 rounded-md border border-border bg-muted/30 px-2.5 text-xs font-medium text-foreground sm:flex"
            >
              <Building2 className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="max-w-[140px] truncate">
                {activeOrganization.name}
              </span>
            </div>
          )}
        </div>
      )}

      <PermissionGate permission="log_movement">
        <IconButton
          variant="outline"
          label={t("navigation.quickEntry")}
          onClick={() => setQuickEntryOpen(true)}
        >
          <ScanBarcode className="h-4 w-4" />
        </IconButton>
      </PermissionGate>

      <PermissionGate permission="create_item">
        <IconButton
          variant="outline"
          label={t("navigation.newItem")}
          onClick={() => navigate({ to: "/app/catalog", search: { newItem: "true" } })}
        >
          <Plus className="h-4 w-4" />
        </IconButton>
      </PermissionGate>

      <NotificationBell onClick={() => setNotifOpen(true)} />

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="flex items-center gap-1.5 rounded-full py-1 pe-2 ps-1 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={t("navigation.userMenu")}
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted">
              <User className="h-3.5 w-3.5 text-muted-foreground" />
            </div>
            <span className="hidden text-sm font-medium md:inline-block">{displayName}</span>
            <ChevronDown className="hidden h-3.5 w-3.5 text-muted-foreground md:inline-block" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuLabel className="flex items-center justify-between font-normal text-xs text-muted-foreground">
            {displayName}
            <Badge
              variant="outline"
              className={`ms-2 text-xs font-semibold uppercase ${ROLE_BADGE_STYLES[role]}`}
            >
              {t(`navigation.${role}`)}
            </Badge>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <PermissionGate permission="access_settings">
            <DropdownMenuItem onClick={() => navigate({ to: "/app/settings" })}>
              <Settings className="me-2 h-4 w-4" />
              {t("navigation.settings")}
            </DropdownMenuItem>
          </PermissionGate>
          {isDemo ? (
            <DropdownMenuItem onClick={handleExit}>
              <LogOut className="me-2 h-4 w-4" />
              {t("navigation.exitDemo")}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onClick={handleSignOut}>
              <LogOut className="me-2 h-4 w-4" />
              {t("navigation.logout")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side={i18n.dir() === "rtl" ? "right" : "left"}
          className="w-[260px] p-0"
          aria-describedby={undefined}
        >
          <SheetTitle className="sr-only">{t("navigation.navigation")}</SheetTitle>
          <Sidebar onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <QuickEntryMode open={quickEntryOpen} onOpenChange={setQuickEntryOpen} />
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      <NotificationCenter
        open={notifOpen}
        onOpenChange={setNotifOpen}
        onOpenPrefs={() => {
          setNotifOpen(false);
          setTimeout(() => setPrefsOpen(true), 300);
        }}
      />
      <NotificationPreferences open={prefsOpen} onOpenChange={setPrefsOpen} />
    </header>
  );
}
