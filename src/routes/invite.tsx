import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2, MailCheck, Package } from "lucide-react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useOrganization } from "@/hooks/useOrganization";
import { mapSupabaseOrgError, type OrganizationErrorCode } from "@/lib/organizations";
import {
  clearPendingInvitationToken,
  getPendingInvitationToken,
  readInvitationTokenFromHash,
  savePendingInvitationToken,
} from "@/lib/pending-invitation";

export const Route = createFileRoute("/invite")({
  component: InvitePage,
  head: () => ({ meta: [{ title: "Invitation — Stockify" }] }),
});

const ERROR_KEYS: Partial<Record<OrganizationErrorCode, string>> = {
  invalid_invitation_token: "onboarding.errors.invalidToken",
  invitation_not_found: "onboarding.errors.notFound",
  invitation_not_pending: "onboarding.errors.notPending",
  invitation_expired: "onboarding.errors.expired",
  invitation_email_mismatch: "onboarding.errors.emailMismatch",
  email_not_confirmed: "onboarding.errors.emailNotConfirmed",
  forbidden: "onboarding.errors.forbidden",
  unauthenticated: "onboarding.errors.forbidden",
  network: "onboarding.errors.network",
};

/** The token can never succeed again: forget it. Other errors keep it for a retry. */
const TERMINAL_ERRORS: OrganizationErrorCode[] = [
  "invalid_invitation_token",
  "invitation_not_found",
  "invitation_not_pending",
  "invitation_expired",
];

function InvitePage() {
  const { t } = useTranslation("auth");
  const navigate = useNavigate();
  const { user, loading: authLoading, signOut } = useAuth();
  const { acceptInvitation } = useOrganization();
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorCode, setErrorCode] = useState<OrganizationErrorCode | null>(null);

  useEffect(() => {
    const captureLinkToken = () => {
      const fromLink = readInvitationTokenFromHash(window.location.hash);
      if (fromLink) {
        savePendingInvitationToken(fromLink);
        setErrorCode(null);
        // Drop the fragment so the token is not kept in the address bar or history.
        void navigate({ to: "/invite", replace: true });
      }
      setToken(fromLink ?? getPendingInvitationToken());
    };
    captureLinkToken();
    setReady(true);
    // A link opened in a tab already showing /invite only changes the fragment.
    window.addEventListener("hashchange", captureLinkToken);
    return () => window.removeEventListener("hashchange", captureLinkToken);
  }, [navigate]);

  const handleAccept = async () => {
    if (!token) return;
    setSubmitting(true);
    setErrorCode(null);
    try {
      await acceptInvitation(token);
      clearPendingInvitationToken();
      toast.success(t("invite.success"));
      await navigate({ to: "/app/dashboard", replace: true });
    } catch (err) {
      const mapped = mapSupabaseOrgError(err);
      if (TERMINAL_ERRORS.includes(mapped.code)) {
        clearPendingInvitationToken();
        setToken(null);
      }
      setErrorCode(mapped.code);
    } finally {
      setSubmitting(false);
    }
  };

  const handleUseAnotherAccount = async () => {
    setErrorCode(null);
    await signOut();
  };

  const errorText = errorCode ? t(ERROR_KEYS[errorCode] ?? "onboarding.errors.default") : null;

  return (
    <div data-testid="invite-screen" className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-border bg-card p-6 shadow-lg sm:p-8">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Package className="h-5 w-5" aria-hidden />
          </div>
          <span className="text-lg font-bold tracking-tight text-foreground">Stockify</span>
        </div>

        <div className="space-y-1">
          <h1 className="text-xl font-semibold text-foreground">{t("invite.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("invite.subtitle")}</p>
        </div>

        {errorText && (
          <p role="alert" data-testid="invite-page-error" data-error-code={errorCode} className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {errorText}
          </p>
        )}

        {!ready || authLoading ? (
          <div role="status" className="flex justify-center py-4">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden />
            <span className="sr-only">Loading…</span>
          </div>
        ) : !token ? (
          <div className="space-y-4">
            {!errorText && (
              <p data-testid="invite-missing" className="text-sm text-muted-foreground">
                {t("invite.missing")}
              </p>
            )}
            <Button asChild variant="outline" className="w-full">
              <Link to="/">{t("invite.backHome")}</Link>
            </Button>
          </div>
        ) : !user ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{t("invite.signInPrompt")}</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button asChild className="flex-1" data-testid="invite-sign-in">
                <Link to="/login">{t("invite.signIn")}</Link>
              </Button>
              <Button asChild variant="outline" className="flex-1">
                <Link to="/register">{t("invite.createAccount")}</Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {user.email && <p className="text-sm text-muted-foreground">{t("invite.signedInAs", { email: user.email })}</p>}
            <Button className="w-full" onClick={() => void handleAccept()} disabled={submitting} data-testid="invite-accept">
              {submitting ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <MailCheck className="mr-2 h-4 w-4" aria-hidden />
              )}
              {submitting ? t("invite.accepting") : t("invite.accept")}
            </Button>
            <Button variant="ghost" className="w-full" onClick={() => void handleUseAnotherAccount()} disabled={submitting}>
              {t("invite.useAnotherAccount")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
