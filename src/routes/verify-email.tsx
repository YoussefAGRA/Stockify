import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Mail, Loader2, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { getSession, getCurrentUser } from "@/lib/supabase/auth";
import { supabase } from "@/lib/supabase/client";

interface VerifyEmailSearch {
  email?: string;
  fullName?: string;
  password?: string;
  confirmPassword?: string;
}

interface RegisterFormDraft {
  fullName?: string;
  password?: string;
  confirmPassword?: string;
}

const RESEND_COOLDOWN_SECONDS = 60;
const REGISTER_FORM_DRAFT_KEY = "stockify:register-form-draft";

function readRegisterFormDraft(): RegisterFormDraft {
  try {
    const raw = sessionStorage.getItem(REGISTER_FORM_DRAFT_KEY);
    if (!raw) return {};

    const parsed = JSON.parse(raw) as RegisterFormDraft;
    return {
      fullName: typeof parsed.fullName === "string" ? parsed.fullName : undefined,
      password: typeof parsed.password === "string" ? parsed.password : undefined,
      confirmPassword:
        typeof parsed.confirmPassword === "string" ? parsed.confirmPassword : undefined,
    };
  } catch {
    return {};
  }
}

function saveRegisterFormDraft(draft: RegisterFormDraft) {
  try {
    sessionStorage.setItem(REGISTER_FORM_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // ignore storage errors
  }
}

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
  const [resendLoading, setResendLoading] = useState(false);
  const [resendSuccess, setResendSuccess] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (emailFromSearch) {
      setResolvedEmail(emailFromSearch);
      return;
    }

    void getSession().then(({ session }) => {
      if (session?.user?.email) {
        setResolvedEmail(session.user.email);
      }
    });
  }, [emailFromSearch]);

  useEffect(() => {
    const draft: RegisterFormDraft = { fullName, password, confirmPassword };
    if (!draft.fullName && !draft.password && !draft.confirmPassword) return;

    saveRegisterFormDraft({
      ...readRegisterFormDraft(),
      ...draft,
    });
  }, [fullName, password, confirmPassword]);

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
      search: draft.fullName ? { fullName: draft.fullName } : {},
    });
  }

  useEffect(() => {
    if (cooldown <= 0) return;

    const intervalId = setInterval(() => {
      setCooldown((current) => Math.max(0, current - 1));
    }, 1000);

    return () => clearInterval(intervalId);
  }, [cooldown > 0]);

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

  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | undefined;
    let redirectTimeoutId: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const checkVerification = async () => {
      if (stopped) return;

      try {
        const { session } = await getSession();
        if (!session) return;

        const user = await getCurrentUser();
        if (!user?.email_confirmed_at) return;

        stopped = true;
        if (intervalId !== undefined) clearInterval(intervalId);
        setIsVerified(true);

        redirectTimeoutId = setTimeout(() => {
          navigate({ to: "/app/dashboard" });
        }, 2000);
      } catch {
        // ignore polling errors and continue retrying
      }
    };

    intervalId = setInterval(checkVerification, 5000);
    void checkVerification();

    return () => {
      stopped = true;
      if (intervalId !== undefined) clearInterval(intervalId);
      if (redirectTimeoutId !== undefined) clearTimeout(redirectTimeoutId);
    };
  }, [navigate]);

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
