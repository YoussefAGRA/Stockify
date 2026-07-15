import { useEffect } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Mail, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getSession } from "@/lib/supabase/auth";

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

  useEffect(() => {
    const intervalId = window.setInterval(async () => {
      try {
        const sessionResult = await getSession();
        const session = (sessionResult as any)?.session ?? null;
        const user = session?.user ?? null;
        const isVerified = !!user?.email_confirmed_at;

        if (session && user && isVerified) {
          clearInterval(intervalId);
          navigate({ to: "/app/dashboard" });
        }
      } catch (error) {
        // ignore polling errors and continue retrying
      }
    }, 5000);

    return () => {
      clearInterval(intervalId);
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
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
            <div className="text-left">
              <p className="text-sm font-medium text-foreground">Waiting for email verification</p>
              <p className="text-xs text-muted-foreground">You can leave this page open while we verify your account.</p>
            </div>
          </div>

          <Button variant="outline" onClick={() => navigate({ to: "/login" })}>
            Return to login
          </Button>
        </div>
      </div>
    </div>
  );
}
