import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Mail, Loader2, CheckCircle2, AlertCircle, Clock, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { supabase } from "@/lib/supabase/client";
import {
  type RegisterFormDraft,
  readRegisterFormDraft,
  saveRegisterFormDraft,
} from "@/lib/register-draft";
import { getVerificationToken, hashVerificationToken, clearVerificationToken } from "@/lib/verification-token";
import { useTranslation, Trans } from "react-i18next";
import { LanguageSelector } from "@/components/shared/LanguageSelector";

interface VerifyEmailSearch {
  email?: string;
  fullName?: string;
}

const RESEND_COOLDOWN_SECONDS = 60;
const MAX_POLLING_DURATION_MS = 15 * 60 * 1000; // 15 minutes

export const Route = createFileRoute("/verify-email")({
  component: VerifyEmailPage,
  head: () => ({
    meta: [{ title: "Verify Email — Stockify" }],
  }),
  validateSearch: (search: Record<string, unknown>): VerifyEmailSearch => ({
    email: typeof search.email === "string" ? search.email : undefined,
    fullName: typeof search.fullName === "string" ? search.fullName : undefined,
  }),
});

function maskEmail(email: string | undefined): string {
  if (!email) return "your email";
  const [localPart, domain] = email.split("@");
  if (!domain) return email;
  if (localPart.length <= 2) return `${localPart[0]}***@${domain}`;
  return `${localPart[0]}${localPart[1]}***@${domain}`;
}

function VerifyEmailPage() {
  const { t } = useTranslation("auth");
  const navigate = useNavigate();
  const {
    email: emailFromSearch,
    fullName,
  } = Route.useSearch();
  const [resolvedEmail, setResolvedEmail] = useState(emailFromSearch);
  const [emailConfirmed, setEmailConfirmed] = useState(false);
  const [hasLocalSession, setHasLocalSession] = useState(false);
  const [isExpired, setIsExpired] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendSuccess, setResendSuccess] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  // Guards against double redirects
  const hasRedirectedToDashboard = useRef(false);
  const hasRedirectedToLogin = useRef(false);
  const pollingInterval = useRef<NodeJS.Timeout | null>(null);

  // ── Persist draft form data ──────────────────────────────────────────────
  useEffect(() => {
    const draft: RegisterFormDraft = { fullName };
    if (!draft.fullName) return;

    saveRegisterFormDraft({
      ...readRegisterFormDraft(),
      ...draft,
    });
  }, [fullName]);

  // ── Resend cooldown timer ────────────────────────────────────────────────
  useEffect(() => {
    if (cooldown <= 0) return;

    const intervalId = setInterval(() => {
      setCooldown((current) => Math.max(0, current - 1));
    }, 1000);

    return () => clearInterval(intervalId);
  }, [cooldown > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Helper: redirects ───────────────────────────────────────────────────
  function triggerDashboardRedirect() {
    if (hasRedirectedToDashboard.current) return;
    hasRedirectedToDashboard.current = true;
    setEmailConfirmed(true);
    setHasLocalSession(true);
    clearVerificationToken();
    setTimeout(() => {
      navigate({ to: "/app/dashboard" });
    }, 2000);
  }

  function triggerLoginRedirect() {
    if (hasRedirectedToLogin.current) return;
    hasRedirectedToLogin.current = true;
    setEmailConfirmed(true);
    setHasLocalSession(false);
    clearVerificationToken();
    setTimeout(() => {
      navigate({ to: "/login", search: { email: resolvedEmail } });
    }, 2500);
  }

  // ── RPC Verification logic (Cross-browser) ───────────────────────────────
  async function checkServerStatus() {
    if (emailConfirmed || isExpired) return;

    const token = getVerificationToken();
    if (!token) return;

    try {
      const hash = await hashVerificationToken(token);
      const { data, error } = await supabase.rpc("check_email_confirmed_status", {
        p_token_hash: hash,
      });

      if (error) {
        console.error("RPC error checking status:", error);
        return;
      }

      // No tracking row for this token (e.g. re-signup of an unconfirmed email):
      // stop polling and fall back to the plain "check your inbox" screen.
      if (data?.unknown) {
        if (pollingInterval.current) clearInterval(pollingInterval.current);
        clearVerificationToken();
        return;
      }

      if (data?.expired) {
        setIsExpired(true);
        if (pollingInterval.current) clearInterval(pollingInterval.current);
        return;
      }

      if (data?.confirmed) {
        if (pollingInterval.current) clearInterval(pollingInterval.current);
        // We know server says confirmed, now check local session
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData.session) {
          triggerDashboardRedirect();
        } else {
          triggerLoginRedirect();
        }
      }
    } catch (err) {
      console.error("Error during checkServerStatus:", err);
    }
  }

  // Handle "I have confirmed my email" button
  function handleManualCheck() {
    checkServerStatus();
  }

  // ── Main logic mount ─────────────────────────────────────────────────────
  useEffect(() => {
    let mounted = true;
    const mountTime = Date.now();

    // 1. Setup same-browser auth listener
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return;

      if (event === "SIGNED_IN" && session?.user) {
        if (session.user.email_confirmed_at) {
          if (pollingInterval.current) clearInterval(pollingInterval.current);
          triggerDashboardRedirect();
        } else {
          // Double check server if not locally updated yet
          const { data: serverData } = await supabase.auth.getUser();
          if (serverData.user?.email_confirmed_at) {
            if (pollingInterval.current) clearInterval(pollingInterval.current);
            triggerDashboardRedirect();
          }
        }
      }
    });

    // 2. Setup cross-browser polling
    const rawToken = getVerificationToken();
    if (rawToken) {
      // Immediate first check
      checkServerStatus();

      // Poll every 5s
      pollingInterval.current = setInterval(() => {
        if (!mounted) return;
        
        if (Date.now() - mountTime > MAX_POLLING_DURATION_MS) {
          setIsExpired(true);
          if (pollingInterval.current) clearInterval(pollingInterval.current);
          return;
        }

        checkServerStatus();
      }, 5000);
    }

    return () => {
      mounted = false;
      subscription.unsubscribe();
      if (pollingInterval.current) clearInterval(pollingInterval.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Use another email ────────────────────────────────────────────────────
  function handleUseAnotherEmail() {
    const storedDraft = readRegisterFormDraft();
    const draft: RegisterFormDraft = {
      fullName: fullName ?? storedDraft.fullName,
    };

    saveRegisterFormDraft(draft);
    navigate({ to: "/register" });
  }

  // ── Resend verification email ─────────────────────────────────────────────
  async function handleResend() {
    if (resendLoading || cooldown > 0 || !resolvedEmail || emailConfirmed) return;

    setResendLoading(true);
    setResendSuccess(null);
    setResendError(null);

    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: resolvedEmail,
      });
      if (error) throw error;

      setResendSuccess(t("verify.resendSuccess"));
      setCooldown(RESEND_COOLDOWN_SECONDS);
      
      // Reset expiration if they request a new email
      setIsExpired(false);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : t("verify.resendErrorTitle");
      setResendError(message);
    } finally {
      setResendLoading(false);
    }
  }

  const handleOpenEmailApp = () => {
    window.location.href = "mailto:";
  };

  const isResendDisabled = resendLoading || cooldown > 0 || !resolvedEmail || emailConfirmed;
  const maskedEmail = maskEmail(resolvedEmail);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-16 relative overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-primary/10 via-background to-background pointer-events-none" />
      <Link to="/" className="absolute start-4 top-4 z-50 inline-flex items-center gap-2 rounded-md font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground"><Package className="h-5 w-5" /></span>
        <span>Stockify</span>
      </Link>
      
      <div className="absolute top-4 end-4 z-50">
        <LanguageSelector />
      </div>

      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-8 sm:p-10 shadow-2xl relative z-10">
        
        {emailConfirmed ? (
          <div className="text-center space-y-6 animate-in fade-in duration-500">
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-stock-healthy/10 text-stock-healthy">
              <CheckCircle2 className="h-10 w-10" />
            </div>
            <div className="space-y-2">
              <h2 className="text-3xl font-semibold tracking-tight text-foreground">{t("verify.confirmedTitle")}</h2>
              <p className="text-muted-foreground text-sm">
                {hasLocalSession 
                  ? t("verify.redirecting") 
                  : t("verify.signInToContinue")}
              </p>
            </div>
            <div className="flex justify-center pt-4">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          </div>
        ) : verifyError ? (
          <div className="text-center space-y-6 animate-in fade-in duration-500">
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <AlertCircle className="h-10 w-10" />
            </div>
            <div className="space-y-2">
              <h2 className="text-3xl font-semibold tracking-tight text-foreground">{t("verify.failedTitle")}</h2>
              <p className="text-muted-foreground text-sm">{verifyError}</p>
            </div>
            <div className="space-y-3 pt-4">
              <Button className="w-full h-11" onClick={handleManualCheck}>
                {t("verify.retry")}
              </Button>
              <Button variant="outline" className="w-full h-11" onClick={() => navigate({ to: "/login", search: { email: resolvedEmail } })}>
                {t("verify.goToSignIn")}
              </Button>
            </div>
          </div>
        ) : isExpired ? (
          <div className="text-center space-y-6 animate-in fade-in duration-500">
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-orange-500/10 text-orange-500">
              <Clock className="h-10 w-10" />
            </div>
            <div className="space-y-2">
              <h2 className="text-3xl font-semibold tracking-tight text-foreground">{t("verify.expiredTitle")}</h2>
              <p className="text-muted-foreground text-sm">
                {t("verify.expiredDescription")}
              </p>
            </div>
            
            {resendError && (
              <Alert variant="destructive" className="text-left rtl:text-right">
                <AlertTitle>{t("verify.resendErrorTitle")}</AlertTitle>
                <AlertDescription>{resendError}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-3 pt-4">
              <Button
                className="w-full h-11"
                onClick={handleResend}
                disabled={isResendDisabled}
              >
                {resendLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {cooldown > 0 ? t("verify.resendCooldown", { seconds: cooldown }) : t("verify.resend")}
              </Button>
              <Button variant="outline" className="w-full h-11" onClick={handleUseAnotherEmail}>
                {t("verify.returnToRegister")}
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center space-y-6 animate-in fade-in duration-500">
            <div className="relative mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-primary/10 transition-transform hover:scale-105">
              <Mail className="h-10 w-10 text-primary animate-pulse motion-reduce:animate-none" />
              <div className="absolute -bottom-1 -right-1 flex h-9 w-9 items-center justify-center rounded-full bg-background border-4 border-background shadow-sm rtl:-bottom-1 rtl:-left-1 rtl:right-auto">
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground motion-reduce:animate-none" />
              </div>
            </div>
            <div className="space-y-2">
              <h2 className="text-3xl font-semibold tracking-tight text-foreground">{t("verify.title")}</h2>
              <p className="text-muted-foreground text-sm leading-relaxed">
                <Trans i18nKey="verify.description" ns="auth">
                  We've sent a verification link to <strong className="font-medium text-foreground">{maskedEmail}</strong>.
                </Trans>
              </p>
              <p className="text-xs text-muted-foreground mt-2">
                {t("verify.autoUpdate")}
              </p>
            </div>

            {resendSuccess && (
              <Alert className="border-stock-healthy/50 bg-stock-healthy/5 text-stock-healthy text-left rtl:text-right py-3">
                <CheckCircle2 className="h-4 w-4" />
                <AlertDescription className="text-xs">{resendSuccess}</AlertDescription>
              </Alert>
            )}
            
            {resendError && (
              <Alert variant="destructive" className="text-left rtl:text-right py-3">
                <AlertTitle className="text-xs font-semibold">{t("verify.errorTitle")}</AlertTitle>
                <AlertDescription className="text-xs">{resendError}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-3 pt-4">
              <Button className="w-full h-11" onClick={handleOpenEmailApp}>
                {t("verify.openEmailApp")}
              </Button>
              
              <Button variant="outline" className="w-full h-11" onClick={handleManualCheck}>
                {t("verify.iConfirmed")}
              </Button>

              <Button
                variant="ghost"
                className="w-full h-11 text-muted-foreground hover:text-foreground"
                onClick={handleResend}
                disabled={isResendDisabled}
              >
                {resendLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {cooldown > 0 ? t("verify.resendCooldown", { seconds: cooldown }) : t("verify.resend")}
              </Button>
            </div>

            <div className="flex items-center justify-center gap-4 text-xs text-muted-foreground pt-6 border-t border-border mt-2">
              <button onClick={handleUseAnotherEmail} className="hover:text-foreground transition-colors font-medium">
                {t("verify.useAnotherEmail")}
              </button>
              <span>•</span>
              <button onClick={() => navigate({ to: "/login", search: { email: resolvedEmail } })} className="hover:text-foreground transition-colors font-medium">
                {t("verify.goToSignIn")}
              </button>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
