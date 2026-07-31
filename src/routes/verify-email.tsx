import { useEffect, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Mail, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { supabase } from "@/lib/supabase/client";
import {
  type RegisterFormDraft,
  readRegisterFormDraft,
  saveRegisterFormDraft,
} from "@/lib/register-draft";
import { getVerificationToken, hashVerificationToken, clearVerificationToken } from "@/lib/verification-token";

interface VerifyEmailSearch {
  email?: string;
  fullName?: string;
  password?: string;
  confirmPassword?: string;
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
    password: typeof search.password === "string" ? search.password : undefined,
    confirmPassword:
      typeof search.confirmPassword === "string" ? search.confirmPassword : undefined,
  }),
});

function VerifyEmailPage() {
  const navigate = useNavigate();
  const {
    email: emailFromSearch,
    fullName,
    password,
    confirmPassword,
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
    const draft: RegisterFormDraft = { fullName, password, confirmPassword };
    if (!draft.fullName && !draft.password && !draft.confirmPassword) return;

    saveRegisterFormDraft({
      ...readRegisterFormDraft(),
      ...draft,
    });
  }, [fullName, password, confirmPassword]);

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
      password: password ?? storedDraft.password,
      confirmPassword: confirmPassword ?? storedDraft.confirmPassword,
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

      setResendSuccess("Verification email sent. Please check your inbox.");
      setCooldown(RESEND_COOLDOWN_SECONDS);
      
      // Reset expiration if they request a new email
      setIsExpired(false);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to resend verification email.";
      setResendError(message);
    } finally {
      setResendLoading(false);
    }
  }

  const isResendDisabled = resendLoading || cooldown > 0 || !resolvedEmail || emailConfirmed;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-16">
      <div className="w-full max-w-2xl rounded-[2rem] border border-border bg-card p-10 shadow-2xl shadow-black/5">
        <div className="flex flex-col items-center gap-8 text-center">
          <div className="rounded-3xl bg-primary/5 p-7 text-primary shadow-inner shadow-primary/10 transition-all duration-300 hover:scale-[1.01]">
            <Mail className="h-20 w-20" />
          </div>

          <div className="space-y-3">
            <h1 className="text-4xl font-semibold tracking-tight text-foreground">Verify your email</h1>
            <p className="text-base text-muted-foreground">We've sent a verification email to:</p>
            <p className="break-words text-xl font-medium text-foreground">{resolvedEmail ?? "email@example.com"}</p>
            <Button variant="link" className="h-auto p-0 text-sm" onClick={handleUseAnotherEmail} disabled={emailConfirmed}>
              Use another email
            </Button>
          </div>

          {verifyError ? (
            <Alert variant="destructive" className="w-full text-left">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Verification failed</AlertTitle>
              <AlertDescription>{verifyError}</AlertDescription>
            </Alert>
          ) : null}

          {resendError ? (
            <Alert variant="destructive" className="w-full text-left">
              <AlertTitle>Unable to resend email</AlertTitle>
              <AlertDescription>{resendError}</AlertDescription>
            </Alert>
          ) : null}

          {resendSuccess ? (
            <Alert className="w-full border-green-500/50 text-green-700 text-left dark:text-green-400">
              <AlertTitle>Email sent</AlertTitle>
              <AlertDescription>{resendSuccess}</AlertDescription>
            </Alert>
          ) : null}

          {!emailConfirmed && !isExpired && (
            <div className="space-y-2 rounded-3xl border border-border bg-muted/70 p-6 shadow-sm">
              <p className="text-sm text-muted-foreground">Please check your inbox and click the verification link.</p>
              <p className="text-sm text-muted-foreground">This page will automatically continue once your email has been verified.</p>
            </div>
          )}

          {isExpired && !emailConfirmed && (
             <div className="space-y-2 rounded-3xl border border-border bg-orange-50/50 p-6 shadow-sm dark:bg-orange-950/20">
               <AlertCircle className="h-6 w-6 text-orange-600 mx-auto mb-2" />
               <p className="text-sm font-medium text-orange-700 dark:text-orange-400">Still waiting for confirmation?</p>
               <p className="text-sm text-muted-foreground">Open the confirmation link or check your spam folder.</p>
             </div>
          )}

          <div className="flex items-center gap-3 rounded-3xl bg-background/80 px-6 py-5 shadow-sm ring-1 ring-border">
            {emailConfirmed ? (
              <>
                <CheckCircle2 className="h-10 w-10 text-green-600" />
                <div className="text-left">
                  <p className="text-sm font-medium text-foreground">Email confirmed</p>
                  <p className="text-xs text-muted-foreground">
                    {hasLocalSession ? "Redirecting to your dashboard…" : "Sign in to continue on this browser."}
                  </p>
                </div>
              </>
            ) : (
              <>
                <Loader2 className="h-10 w-10 animate-spin text-primary" />
                <div className="text-left">
                  <p className="text-sm font-medium text-foreground">Waiting for email verification</p>
                  <p className="text-xs text-muted-foreground">You can leave this page open while we verify your account.</p>
                </div>
              </>
            )}
          </div>

          <div className="flex w-full flex-col items-center gap-3">
            {!emailConfirmed && (
              <Button
                variant="outline"
                className="w-full max-w-sm"
                onClick={handleManualCheck}
              >
                I have confirmed my email
              </Button>
            )}

            <Button
              variant="secondary"
              className="w-full max-w-sm"
              onClick={handleResend}
              disabled={isResendDisabled}
            >
              {resendLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Sending…
                </>
              ) : cooldown > 0 ? (
                `Resend verification email (${cooldown}s)`
              ) : (
                "Resend verification email"
              )}
            </Button>

            {cooldown > 0 ? (
              <p className="text-xs text-muted-foreground">
                You can request another email in {cooldown} second{cooldown === 1 ? "" : "s"}.
              </p>
            ) : null}
          </div>

          <Button variant="outline" onClick={() => navigate({ to: "/login", search: { email: resolvedEmail } })}>
            Return to login
          </Button>
        </div>
      </div>
    </div>
  );
}
