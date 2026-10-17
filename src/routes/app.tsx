import { createFileRoute, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { DemoBanner } from "@/components/layout/DemoBanner";
import { BottomNav } from "@/components/layout/BottomNav";
import { ShortcutsHelpDialog } from "@/components/command/ShortcutsHelpDialog";
import { PageTransition } from "@/components/shared/PageTransition";
import { useAuth } from "@/hooks/useAuth";
import { useDemo } from "@/hooks/useDemo";
import { useRole } from "@/hooks/useRole";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { canAccessRoute } from "@/lib/route-guard";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";

export const Route = createFileRoute("/app")({
  component: AppLayout,
});

function AppLayout() {
  const { t } = useTranslation("common");
  const { user, loading: authLoading } = useAuth();
  const { isDemo } = useDemo();
  const { role, loading: roleLoading } = useRole();
  const navigate = useNavigate();
  const location = useLocation();
  const [helpOpen, setHelpOpen] = useState(false);

  const isAuthenticatedOrDemo = Boolean(user) || isDemo;
  const isAuthOrRoleLoading = !isDemo && (authLoading || (Boolean(user) && roleLoading));
  const hasRouteAccess = canAccessRoute(location.pathname, role);

  // Global keyboard shortcuts
  useKeyboardShortcuts({ onHelpOpen: () => setHelpOpen(true) });

  // Role-based route guard (waits until session and role resolution complete)
  useEffect(() => {
    if (!isAuthOrRoleLoading && isAuthenticatedOrDemo && !hasRouteAccess) {
      toast.error(t("navigation.accessDenied"));
      navigate({ to: "/app/dashboard", replace: true });
    }
  }, [hasRouteAccess, isAuthOrRoleLoading, isAuthenticatedOrDemo, location.pathname, navigate, t]);

  useEffect(() => {
    if (!authLoading && !user && !isDemo) {
      navigate({ to: "/", replace: true });
    }
  }, [authLoading, isDemo, user, navigate]);

  if (isAuthOrRoleLoading || (!isDemo && !user) || !hasRouteAccess) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-muted-foreground" />
      </div>
    );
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
