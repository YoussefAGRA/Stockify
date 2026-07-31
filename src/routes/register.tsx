import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { signUp } from "@/lib/supabase/auth";
import {
  readRegisterFormDraft,
  saveRegisterFormDraft,
  clearRegisterFormDraft,
} from "@/lib/register-draft";
import { supabase } from "@/lib/supabase/client";
import {
  generateVerificationToken,
  hashVerificationToken,
  saveVerificationToken,
} from "@/lib/verification-token";

export const Route = createFileRoute("/register")({
  component: RegisterPage,
  head: () => ({
    meta: [{ title: "Register — Stockify" }],
  }),
});

function RegisterPage() {
  const navigate = useNavigate();
  const [draft] = useState(() => readRegisterFormDraft());
  const [fullName, setFullName] = useState(draft.fullName ?? "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState(draft.password ?? "");
  const [confirmPassword, setConfirmPassword] = useState(draft.confirmPassword ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    // Clear temporary storage once draft has been restored into state
    clearRegisterFormDraft();
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      saveRegisterFormDraft({ fullName, password, confirmPassword });
      const data = await signUp(email, password);
      
      // Cross-browser verification tracking
      if (data.user?.id) {
        try {
          const rawToken = generateVerificationToken();
          if (rawToken) {
            const tokenHash = await hashVerificationToken(rawToken);
            const { error: rpcError } = await supabase.rpc("create_email_verification", {
              p_user_id: data.user.id,
              p_token_hash: tokenHash,
            });
            
            if (!rpcError) {
              saveVerificationToken(rawToken);
            }
          }
        } catch (trackingErr) {
          // Ignore tracking errors to not block the successful signup
          console.error("Failed to setup cross-browser verification tracking", trackingErr);
        }
      }

      setSuccess("Account created successfully. Please verify your email to continue.");
      navigate({ to: "/verify-email", search: { email } });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to create account.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-16">
      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-8 shadow-lg">
        <div className="space-y-2 text-center">
          <h1 className="text-3xl font-semibold">Create your account</h1>
          <p className="text-sm text-muted-foreground">
            Register with your email and password to start using Stockify.
          </p>
        </div>

        <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
          {error ? (
            <Alert variant="destructive">
              <AlertTitle>Registration error</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          {success ? (
            <Alert variant="success">
              <AlertTitle>Registration successful</AlertTitle>
              <AlertDescription>{success}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-4">
            <div>
              <Label htmlFor="fullName">Full Name</Label>
              <Input
                id="fullName"
                type="text"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                placeholder="Jane Doe"
                required
                disabled={loading}
                className="mt-2"
              />
            </div>
            <div>
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
                disabled={loading}
                className="mt-2"
              />
            </div>
            <div>
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="••••••••"
                required
                disabled={loading}
                className="mt-2"
              />
            </div>
            <div>
              <Label htmlFor="confirmPassword">Confirm Password</Label>
              <Input
                id="confirmPassword"
                type="password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="••••••••"
                required
                disabled={loading}
                className="mt-2"
              />
            </div>
          </div>

          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? "Creating account…" : "Create account"}
          </Button>
        </form>
      </div>
    </div>
  );
}
