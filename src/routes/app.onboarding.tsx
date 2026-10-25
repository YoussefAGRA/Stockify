import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Building2,
  KeyRound,
  Loader2,
  LogOut,
  Package,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { LanguageSelector } from "@/components/shared/LanguageSelector";
import { useAuth } from "@/hooks/useAuth";
import { useOrganization } from "@/hooks/useOrganization";
import {
  isOrganizationServiceError,
  mapSupabaseOrgError,
  slugifyOrganizationName,
  type OrganizationErrorCode,
} from "@/lib/supabase/organizations";

interface OnboardingSearch {
  invite?: string;
  token?: string;
}

export const Route = createFileRoute("/app/onboarding")({
  component: OnboardingPage,
  head: () => ({
    meta: [{ title: "Workspace Setup — Stockify" }],
  }),
  validateSearch: (search: Record<string, unknown>): OnboardingSearch => ({
    invite: typeof search.invite === "string" ? search.invite : undefined,
    token: typeof search.token === "string" ? search.token : undefined,
  }),
});

type OnboardingMode = "create" | "join";

function OnboardingPage() {
  const { t } = useTranslation("auth");
  const navigate = useNavigate();
  const search = Route.useSearch();
  const { user, signOut } = useAuth();
  const {
    activeOrganization,
    createOrganization,
    acceptInvitation,
    loading: orgLoading,
    initialized: orgInitialized,
  } = useOrganization();

  const initialToken = (search.invite ?? search.token ?? "").trim();
  const [mode, setMode] = useState<OnboardingMode>(() =>
    initialToken ? "join" : "create",
  );
  const [companyName, setCompanyName] = useState("");
  const [companySlug, setCompanySlug] = useState("");
  const [invitationToken, setInvitationToken] = useState(initialToken);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<OrganizationErrorCode | null>(null);

  useEffect(() => {
    const nextToken = (search.invite ?? search.token ?? "").trim();
    if (nextToken) {
      setInvitationToken(nextToken);
      setMode("join");
      // Keep the token in the form only, not in the address bar or browser history.
      void navigate({ to: "/app/onboarding", search: {}, replace: true });
    }
  }, [navigate, search.invite, search.token]);

  useEffect(() => {
    if (orgInitialized && !orgLoading && activeOrganization?.id) {
      navigate({ to: "/app/dashboard", replace: true });
    }
  }, [activeOrganization?.id, navigate, orgInitialized, orgLoading]);

  const resolveErrorText = (code: OrganizationErrorCode, fallbackMessage: string): string => {
    switch (code) {
      case "invalid_organization_name":
        return t("onboarding.errors.invalidName");
      case "organization_slug_taken":
        return t("onboarding.errors.slugTaken");
      case "invalid_invitation_token":
        return t("onboarding.errors.invalidToken");
      case "invitation_not_found":
        return t("onboarding.errors.notFound");
      case "invitation_not_pending":
        return t("onboarding.errors.notPending");
      case "invitation_expired":
        return t("onboarding.errors.expired");
      case "invitation_email_mismatch":
        return t("onboarding.errors.emailMismatch");
      case "email_not_confirmed":
        return t("onboarding.errors.emailNotConfirmed");
      case "forbidden":
      case "unauthenticated":
        return t("onboarding.errors.forbidden");
      case "network":
        return t("onboarding.errors.network");
      default:
        return fallbackMessage || t("onboarding.errors.default");
    }
  };

  const handleModeSwitch = (nextMode: OnboardingMode) => {
    if (submitting) return;
    setMode(nextMode);
    setErrorMessage(null);
    setErrorCode(null);
  };

  const handleCreateSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setErrorCode(null);

    const trimmedName = companyName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 120) {
      setErrorCode("invalid_organization_name");
      setErrorMessage(t("onboarding.errors.invalidName"));
      return;
    }

    setSubmitting(true);
    try {
      const normalizedSlug = companySlug.trim()
        ? slugifyOrganizationName(companySlug)
        : undefined;
      await createOrganization({
        name: trimmedName,
        slug: normalizedSlug,
      });
      toast.success(t("onboarding.createSuccess"));
      await navigate({ to: "/app/dashboard", replace: true });
    } catch (err) {
      const mapped = isOrganizationServiceError(err) ? err : mapSupabaseOrgError(err);
      setErrorCode(mapped.code);
      setErrorMessage(resolveErrorText(mapped.code, mapped.message));
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setErrorCode(null);

    const trimmedToken = invitationToken.trim();
    if (!trimmedToken) {
      setErrorCode("invalid_invitation_token");
      setErrorMessage(t("onboarding.errors.invalidToken"));
      return;
    }

    setSubmitting(true);
    try {
      await acceptInvitation(trimmedToken);
      toast.success(t("onboarding.joinSuccess"));
      await navigate({ to: "/app/dashboard", replace: true });
    } catch (err) {
      const mapped = isOrganizationServiceError(err) ? err : mapSupabaseOrgError(err);
      setErrorCode(mapped.code);
      setErrorMessage(resolveErrorText(mapped.code, mapped.message));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    await navigate({ to: "/", replace: true });
  };

  const suggestedSlug = slugifyOrganizationName(companyName);

  return (
    <div
      data-testid="onboarding-screen"
      className="flex min-h-screen flex-col bg-background"
    >
      {/* Top Bar */}
      <header className="flex h-16 items-center justify-between border-b border-border bg-card px-4 sm:px-8">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <Package className="h-5 w-5" />
          </div>
          <span className="text-lg font-bold tracking-tight text-foreground">
            Stockify
          </span>
        </div>

        <div className="flex items-center gap-3">
          {user?.email && (
            <span className="hidden text-xs text-muted-foreground sm:inline-block">
              {t("onboarding.signedInAs", { email: user.email })}
            </span>
          )}
          <LanguageSelector />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleSignOut}
            data-testid="onboarding-signout"
          >
            <LogOut className="me-1.5 h-3.5 w-3.5" />
            {t("onboarding.signOut")}
          </Button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-lg sm:p-8">
          <div className="text-center">
            <span className="inline-flex items-center rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
              {t("onboarding.badge")}
            </span>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {t("onboarding.title")}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {t("onboarding.subtitle")}
            </p>
          </div>

          {/* Mode Tabs */}
          <div
            role="tablist"
            aria-label={t("onboarding.badge")}
            className="mt-6 grid grid-cols-2 gap-2 rounded-xl bg-muted p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "create"}
              data-testid="onboarding-tab-create"
              onClick={() => handleModeSwitch("create")}
              disabled={submitting}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-all ${
                mode === "create"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Building2 className="h-4 w-4 shrink-0" />
              <span>{t("onboarding.createTab")}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={mode === "join"}
              data-testid="onboarding-tab-join"
              onClick={() => handleModeSwitch("join")}
              disabled={submitting}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-all ${
                mode === "join"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <KeyRound className="h-4 w-4 shrink-0" />
              <span>{t("onboarding.joinTab")}</span>
            </button>
          </div>

          {/* Error Banner */}
          <div aria-live="polite" aria-atomic="true" className="mt-5">
            {errorMessage && (
              <Alert
                variant="destructive"
                data-testid="onboarding-error"
                data-error-code={errorCode ?? "unknown"}
              >
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{errorMessage}</AlertDescription>
              </Alert>
            )}
          </div>

          {/* Forms */}
          {mode === "create" ? (
            <form
              onSubmit={handleCreateSubmit}
              className="mt-6 space-y-5"
              data-testid="create-organization-form"
            >
              <div className="space-y-2">
                <Label htmlFor="org-name">{t("onboarding.companyNameLabel")}</Label>
                <Input
                  id="org-name"
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder={t("onboarding.companyNamePlaceholder")}
                  required
                  minLength={2}
                  maxLength={120}
                  disabled={submitting}
                  autoFocus
                  className="h-11"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="org-slug">{t("onboarding.companySlugLabel")}</Label>
                <Input
                  id="org-slug"
                  type="text"
                  value={companySlug}
                  onChange={(e) => setCompanySlug(e.target.value)}
                  placeholder={
                    suggestedSlug || t("onboarding.companySlugPlaceholder")
                  }
                  disabled={submitting}
                  className="h-11 font-mono text-sm"
                />
                <p className="text-xs text-muted-foreground">
                  {t("onboarding.companySlugHint")}
                </p>
              </div>

              <Button
                type="submit"
                className="h-11 w-full text-base"
                disabled={submitting}
                data-testid="create-org-submit"
              >
                {submitting && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
                {submitting
                  ? t("onboarding.creating")
                  : t("onboarding.createSubmit")}
              </Button>
            </form>
          ) : (
            <form
              onSubmit={handleJoinSubmit}
              className="mt-6 space-y-5"
              data-testid="accept-invitation-form"
            >
              <div className="space-y-2">
                <Label htmlFor="invitation-token">
                  {t("onboarding.tokenLabel")}
                </Label>
                <Input
                  id="invitation-token"
                  type="text"
                  value={invitationToken}
                  onChange={(e) => setInvitationToken(e.target.value)}
                  placeholder={t("onboarding.tokenPlaceholder")}
                  required
                  disabled={submitting}
                  autoFocus
                  className="h-11 font-mono text-sm"
                />
                <p className="text-xs text-muted-foreground">
                  {t("onboarding.tokenHint")}
                </p>
              </div>

              <Button
                type="submit"
                className="h-11 w-full text-base"
                disabled={submitting}
                data-testid="accept-invite-submit"
              >
                {submitting && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
                {submitting
                  ? t("onboarding.joining")
                  : t("onboarding.joinSubmit")}
              </Button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
