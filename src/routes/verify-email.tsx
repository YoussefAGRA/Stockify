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

interface VerifyEmailSearch {
  email?: string;
  fullName?: string;
  password?: string;
  confirmPassword?: string;
}

const RESEND_COOLDOWN_SECONDS = 60;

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
  const [isVerified, setIsVerified] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendSuccess, setResendSuccess] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  // Guard: ensures redirect fires at most once regardless of how many events fire
  const hasRedirected = useRef(false);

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

  // ── Helper: confirm and redirect ─────────────────────────────────────────
  function triggerSuccessRedirect() {
    if (hasRedirected.current) return;
    hasRedirected.current = true;
    setIsVerified(true);
    setTimeout(() => {
      navigate({ to: "/app/dashboard" });
    }, 2000);
  }

  // ── Main verification logic ──────────────────────────────────────────────
  useEffect(() => {
    let mounted = true;

    /**
     * Verify the current user server-side.
     * Returns true if the email is confirmed, false otherwise.
     */
    async function checkConfirmed(): Promise<boolean> {
      try {
        const { data, error } = await supabase.auth.getUser();
        if (error || !data.user) return false;

        // Resolve the display email from server data if not in search params
        if (mounted && !emailFromSearch && data.user.email) {
          setResolvedEmail(data.user.email);
        }

        return Boolean(data.user.email_confirmed_at);
      } catch {
        return false;
      }
    }

    // Initial check: handles page reload after confirmation or already-confirmed session
    checkConfirmed().then((confirmed) => {
      if (mounted && confirmed) triggerSuccessRedirect();
    });

    // Reactive listener: fires the moment Supabase exchanges the token from the email link
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return;

      if (event === "SIGNED_IN" && session?.user) {
        // Confirm server-side — never trust localStorage alone
        const confirmed = await checkConfirmed();
        if (mounted && confirmed) triggerSuccessRedirect();
      }

      if (event === "SIGNED_OUT") {
        hasRedirected.current = false;
        setIsVerified(false);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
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

    navigate({
      to: "/register",
    });
  }

  // ── Resend verification email ─────────────────────────────────────────────
  async function handleResend() {
    if (resendLoading || cooldown > 0 || !resolvedEmail || isVerified) return;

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
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to resend verification email.";
      setResendError(message);
    } finally {
      setResendLoading(false);
    }
  }

  const isResendDisabled = resendLoading || cooldown > 0 || !resolvedEmail || isVerified;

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
            <Button variant="link" className="h-auto p-0 text-sm" onClick={handleUseAnotherEmail}>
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

          <div className="space-y-2 rounded-3xl border border-border bg-muted/70 p-6 shadow-sm">
            <p className="text-sm text-muted-foreground">Please check your inbox and click the verification link.</p>
            <p className="text-sm text-muted-foreground">This page will automatically continue once your email has been verified.</p>
          </div>

          <div className="flex items-center gap-3 rounded-3xl bg-background/80 px-6 py-5 shadow-sm ring-1 ring-border">
            {isVerified ? (
              <>
                <CheckCircle2 className="h-10 w-10 text-green-600" />
                <div className="text-left">
                  <p className="text-sm font-medium text-foreground">Email verified successfully</p>
                  <p className="text-xs text-muted-foreground">Redirecting to your dashboard…</p>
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

          <Button variant="outline" onClick={() => navigate({ to: "/login" })}>
            Return to login
          </Button>
        </div>
      </div>
    </div>
  );
}
