import { Outlet, createRootRoute, HeadContent, Link, Scripts } from "@tanstack/react-router";
import { DemoProvider } from "@/contexts/DemoContext";
import { AuthProvider } from "@/contexts/AuthContext";
import { OrganizationProvider } from "@/contexts/OrganizationContext";
import { RoleProvider } from "@/contexts/RoleContext";
import { Toaster } from "@/components/ui/sonner";
import { ErrorBoundary } from "@/components/shared/ErrorBoundary";
import { getLanguageServerFn } from "@/i18n/server";
import { I18nextProvider } from "react-i18next";
import i18n from "@/i18n";
import { Package } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useDemo } from "@/hooks/useDemo";

import appCss from "../styles.css?url";

export const Route = createRootRoute({
  beforeLoad: async () => {
    const lang = await getLanguageServerFn();
    return { lang };
  },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Stockify" },
      { name: "description", content: "Manage inventory with real-time stock tracking, supplier management, purchase orders, and AI-powered demand forecasting." },
      { name: "author", content: "Stockify" },
      { property: "og:title", content: "Stockify" },
      { property: "og:description", content: "Manage inventory with real-time stock tracking, supplier management, purchase orders, and AI-powered demand forecasting." },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "/ui-screenshot-dashboard-v2.png" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: "/ui-screenshot-dashboard-v2.png" },
      { name: "twitter:title", content: "Stockify" },
      { name: "twitter:description", content: "Manage inventory with real-time stock tracking, supplier management, purchase orders, and AI-powered demand forecasting." },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundPage,
});

function NotFoundPage() {
  const { t } = useTranslation("common");
  const { user } = useAuth();
  const { isDemo } = useDemo();

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-16">
      <div className="w-full max-w-md text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <Package className="h-6 w-6" />
        </div>
        <p className="mt-6 text-sm font-semibold text-primary">404</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">{t("navigation.notFoundTitle")}</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">{t("navigation.notFoundDescription")}</p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Button variant="outline" asChild><Link to="/">{t("navigation.returnHome")}</Link></Button>
          {(user || isDemo) && <Button asChild><Link to="/app/dashboard">{t("navigation.goToDashboard")}</Link></Button>}
        </div>
      </div>
    </main>
  );
}

function RootShell({ children }: { children: React.ReactNode }) {
  const { lang } = Route.useRouteContext();
  const dir = lang === "ar" ? "rtl" : "ltr";
  
  return (
    <html lang={lang} dir={dir}>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { lang } = Route.useRouteContext();
  
  // Ensure i18n matches the server-determined language to prevent hydration mismatch
  if (i18n.language !== lang) {
    i18n.changeLanguage(lang);
  }

  return (
    <I18nextProvider i18n={i18n}>
      <AuthProvider>
        <DemoProvider>
          <OrganizationProvider>
            <RoleProvider>
              <ErrorBoundary>
                <Outlet />
              </ErrorBoundary>
              <Toaster position="bottom-right" richColors />
            </RoleProvider>
          </OrganizationProvider>
        </DemoProvider>
      </AuthProvider>
    </I18nextProvider>
  );
}
