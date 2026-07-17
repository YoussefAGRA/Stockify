import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Mail, Loader2, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getSession, getCurrentUser } from "@/lib/supabase/auth";

interface VerifyEmailSearch {
  email?: string;
}

export const Route = createFileRoute("/verify-email")({
  component: VerifyEmailPage,
  head: () => ({
    meta: [{ title: "Verify Email — Stockify" }],
  }),
  validateSearch: (search: Record<string, unknown>): VerifyEmailSearch => ({
    email: typeof search.email === "string" ? search.email : undefined,
  }),
});

function VerifyEmailPage() {
  const navigate = useNavigate();
  const { email } = Route.useSearch();
  const [isVerified, setIsVerified] = useState(false);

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
            <p className="break-words text-xl font-medium text-foreground">{email ?? "email@example.com"}</p>
          </div>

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

          <Button variant="outline" onClick={() => navigate({ to: "/login" })}>
            Return to login
          </Button>
        </div>
      </div>
    </div>
  );
}
