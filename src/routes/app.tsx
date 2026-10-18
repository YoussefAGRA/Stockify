import {
  createFileRoute,
  Outlet,
  useChildMatches,
  useLocation,
  useNavigate,
} from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { AlertTriangle, LogOut, RefreshCw } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { DemoBanner } from "@/components/layout/DemoBanner";
import { BottomNav } from "@/components/layout/BottomNav";
import { ShortcutsHelpDialog } from "@/components/command/ShortcutsHelpDialog";
import { PageTransition } from "@/components/shared/PageTransition";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useDemo } from "@/hooks/useDemo";
import { useOrganization } from "@/hooks/useOrganization";
import { useRole } from "@/hooks/useRole";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { normalizeRoutePath, resolveAppNavigationGuard } from "@/lib/route-guard";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";

export const Route = createFileRoute("/app")({
  component: AppLayout,
});

function AppLayout() {
  const { t } = useTranslation("common");
  const { user, loading: authLoading, signOut } = useAuth();
  const { isDemo } = useDemo();
  const {
    loading: orgLoading,
    initialized: orgInitialized,
    error: orgError,
    refreshOrganizations,
  } = useOrganization();
  const { membershipRole, hasActiveOrganization, loading: roleLoading } = useRole();
  const navigate = useNavigate();
  const location = useLocation();
  const childMatches = useChildMatches();
  const [helpOpen, setHelpOpen] = useState(false);
  const [retryingOrg, setRetryingOrg] = useState(false);

  // Use the committed child match pathname (what <Outlet /> actually renders) so that
  // an in-flight redirect never unmasks a stale restricted child route before the target route commits.
  const committedPathname = childMatches[0]?.pathname ?? location.pathname;

  // Demo mode only applies without a signed-in user (same rule as OrganizationContext/RoleContext);
  // an authenticated user must always go through the organization membership checks.
  const isDemoSession = isDemo && !user;

  const isLoading =
    !isDemoSession &&
    (authLoading || (Boolean(user) && (orgLoading || !orgInitialized || roleLoading)));

  const guardDecision = resolveAppNavigationGuard({
    pathname: committedPathname,
    isAuthenticated: Boolean(user),
    isDemo: isDemoSession,
    isLoading,
    hasOrgError: Boolean(orgError),
    hasActiveOrganization,
    role: membershipRole,
  });

  // Global keyboard shortcuts
  useKeyboardShortcuts({ onHelpOpen: () => setHelpOpen(true) });

  useEffect(() => {
    if (!guardDecision.redirectTo) {
      return;
    }

    if (
      normalizeRoutePath(location.pathname) ===
      normalizeRoutePath(guardDecision.redirectTo)
    ) {
      return;
    }

    if (guardDecision.status === "redirect_access_denied") {
      toast.error(t("navigation.accessDenied"));
    }

    void navigate({ to: guardDecision.redirectTo, replace: true });
  }, [guardDecision.redirectTo, guardDecision.status, location.pathname, navigate, t]);

  const handleRetryOrg = async () => {
    setRetryingOrg(true);
    try {
      await refreshOrganizations();
    } finally {
      setRetryingOrg(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    await navigate({ to: "/", replace: true });
  };

  if (guardDecision.status === "loading" || guardDecision.redirectTo !== null) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-muted-foreground" />
      </div>
    );
  }

  if (guardDecision.status === "org_error") {
    return (
      <div
        data-testid="organization-error-screen"
        className="flex min-h-screen items-center justify-center bg-background px-4 py-12"
      >
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-lg sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-semibold text-foreground">
            {t("navigation.organizationLoadErrorTitle")}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("navigation.organizationLoadErrorDescription")}
          </p>
          {orgError && (
            <p
              data-testid="organization-error-detail"
              className="mt-3 rounded-lg bg-muted px-3 py-2 font-mono text-xs text-muted-foreground"
            >
              {orgError}
            </p>
          )}
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <Button
              type="button"
              onClick={handleRetryOrg}
              disabled={retryingOrg}
              data-testid="org-error-retry"
            >
              <RefreshCw
                className={`me-2 h-4 w-4 ${retryingOrg ? "animate-spin" : ""}`}
              />
              {t("navigation.retryLoadingOrganization")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={handleSignOut}
              data-testid="org-error-signout"
            >
              <LogOut className="me-2 h-4 w-4" />
              {t("navigation.logout")}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (guardDecision.status === "onboarding") {
    return <Outlet />;
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      <DemoBanner />
      <div className="flex flex-1 overflow-hidden">
        <aside className="hidden w-[260px] shrink-0 md:block">
          <Sidebar />
        </aside>
        <div className="flex flex-1 flex-col overflow-hidden">
          <Header />
          <main className="flex-1 overflow-y-auto p-4 pb-20 md:p-8 md:pb-8">
            <AnimatePresence mode="wait">
              <PageTransition routeKey={location.pathname}>
                <Outlet />
              </PageTransition>
            </AnimatePresence>
          </main>
        </div>
      </div>
      <BottomNav />
      <ShortcutsHelpDialog open={helpOpen} onOpenChange={setHelpOpen} />
    </div>
  );
}
