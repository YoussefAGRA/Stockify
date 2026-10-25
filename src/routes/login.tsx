import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signInWithEmail } from "@/lib/supabase/auth";
import { Package, Eye, EyeOff, CheckCircle2, ArrowLeft, Loader2 } from "lucide-react";
import uiScreenshot from "@/assets/ui-screenshot-dashboard-v2.png";
import { useTranslation } from "react-i18next";
import { LanguageSelector } from "@/components/shared/LanguageSelector";
import { useAuth } from "@/hooks/useAuth";
import { useDemo } from "@/hooks/useDemo";
import { getPendingInvitationToken } from "@/lib/pending-invitation";

/** An invitation link opened before signing in resumes on /invite. */
function postLoginDestination(): "/invite" | "/app/dashboard" {
  return getPendingInvitationToken() ? "/invite" : "/app/dashboard";
}

interface LoginSearch {
  email?: string;
}

export const Route = createFileRoute("/login")({
  component: LoginPage,
  head: () => ({
    meta: [{ title: "Login — Stockify" }],
  }),
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    email: typeof search.email === "string" ? search.email : undefined,
  }),
});

function LoginPage() {
  const { t } = useTranslation("auth");
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { isDemo, exitDemoMode } = useDemo();
  const search = Route.useSearch();
  const [email, setEmail] = useState(search.email ?? "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && user) {
      if (isDemo) exitDemoMode();
      navigate({ to: postLoginDestination(), replace: true });
    }
  }, [authLoading, exitDemoMode, isDemo, navigate, user]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await signInWithEmail(email, password);
      if (isDemo) exitDemoMode();
      navigate({ to: postLoginDestination() });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to sign in.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  const isEmailNotConfirmed = error?.toLowerCase().includes("email not confirmed");
  
  // Mapping API errors to translation keys
  const getErrorMessage = (errStr: string) => {
    const lower = errStr.toLowerCase();
    if (lower.includes("invalid credentials")) return t("errors.invalidCredentials");
    if (lower.includes("email not confirmed")) return t("errors.emailNotConfirmed");
    return t("errors.default");
  };

  return (
    <div className="flex min-h-screen bg-background">
      {/* ── Left Panel (Visual) ────────────────────── */}
      <div className="hidden lg:flex lg:w-1/2 flex-col justify-between bg-primary p-12 xl:p-16 text-primary-foreground relative overflow-hidden">
        {/* Background decorative pattern */}
        <div className="absolute inset-0 opacity-10 pointer-events-none">
          <svg className="h-full w-full" fill="none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <path d="M0 100 C 20 0 50 0 100 100 Z" fill="currentColor" />
          </svg>
        </div>

        <div className="relative z-10 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 text-primary-foreground hover:opacity-90 transition-opacity">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20 shadow-sm backdrop-blur-sm">
              <Package className="h-6 w-6 text-white" />
            </div>
            <span className="text-2xl font-bold tracking-tight">Stockify</span>
          </Link>
          <div className="text-primary-foreground">
            <LanguageSelector />
          </div>
        </div>

        <div className="relative z-10 max-w-lg mt-16">
          <h1 className="text-4xl font-bold tracking-tight mb-8">
            {t("login.visualTitle")}
          </h1>
          
          <ul className="space-y-5 text-primary-foreground/90 text-lg">
            {[
              t("login.visualFeatures.realTime"),
              t("login.visualFeatures.alerts"),
              t("login.visualFeatures.multiLocation"),
              t("login.visualFeatures.analytics"),
            ].map((feature) => (
              <li key={feature} className="flex items-center gap-3">
                <div className="rounded-full bg-white/20 p-1">
                  <CheckCircle2 className="h-4 w-4 text-white" />
                </div>
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Dashboard Preview */}
        <div className="relative z-10 mt-16 rounded-tl-2xl rounded-tr-2xl border-t border-l border-r border-white/20 bg-white/10 p-4 pb-0 shadow-2xl backdrop-blur-sm self-end w-[120%] overflow-hidden translate-x-8 rtl:-translate-x-8">
          <img
            src={uiScreenshot}
            alt="Stockify Dashboard Preview"
            className="w-full rounded-tl-xl border border-white/10 shadow-lg"
          />
        </div>
      </div>

      {/* ── Right Panel (Form) ─────────────────────── */}
      <div className="flex w-full flex-col justify-center px-4 py-12 sm:px-6 lg:w-1/2 lg:px-20 xl:px-24 bg-background">
        <div className="mx-auto w-full max-w-sm lg:max-w-md">
          {/* Mobile Logo & Language */}
          <div className="mb-8 flex lg:hidden items-center justify-between">
            <Link to="/" className="flex items-center gap-2.5 text-foreground hover:opacity-90 transition-opacity">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary shadow-sm">
                <Package className="h-6 w-6 text-primary-foreground" />
              </div>
              <span className="text-2xl font-bold tracking-tight">Stockify</span>
            </Link>
            <LanguageSelector />
          </div>

          <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-8 transition-colors">
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
            {t("login.returnHome")}
          </Link>

          <div>
            <h2 className="text-3xl font-semibold tracking-tight text-foreground">{t("login.title")}</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {t("login.subtitle")}
            </p>
          </div>

          <div className="mt-10">
            <form className="space-y-6" onSubmit={handleSubmit}>
              
              <div aria-live="polite" aria-atomic="true">
                {error && (
                  <div className="rounded-lg bg-destructive/10 p-4 text-sm text-destructive border border-destructive/20 mb-6">
                    <p className="font-semibold mb-1">{t("login.authFailed")}</p>
                    <p>{getErrorMessage(error)}</p>
                    {isEmailNotConfirmed && (
                      <Link 
                        to="/verify-email" 
                        search={{ email }} 
                        className="inline-block mt-2 font-medium underline underline-offset-4 hover:text-destructive/80"
                      >
                        {t("login.resendVerification")}
                      </Link>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="email">{t("login.emailLabel")}</Label>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder={t("login.emailPlaceholder")}
                    required
                    disabled={loading}
                    autoFocus
                    className="h-11"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password">{t("login.passwordLabel")}</Label>
                  </div>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder={t("login.passwordPlaceholder")}
                      required
                      disabled={loading}
                      className="h-11 pe-10"
                    />
                    <button
                      type="button"
                      className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground rtl:scale-x-[-1]"
                      onClick={() => setShowPassword(!showPassword)}
                      disabled={loading}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <Button type="submit" className="w-full h-11 text-base" disabled={loading}>
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {t("login.submit")}
              </Button>
            </form>

            <div className="mt-8 text-center text-sm text-muted-foreground">
              {t("login.noAccount")}{" "}
              <Link to="/register" className="font-semibold text-primary hover:underline underline-offset-4">
                {t("login.startTrial")}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

