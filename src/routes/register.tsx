import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { signUp } from "@/lib/supabase/auth";
import {
  readRegisterFormDraft,
  saveRegisterFormDraft,
  clearRegisterFormDraft,
} from "@/lib/register-draft";
import {
  generateVerificationToken,
  hashVerificationToken,
  saveVerificationToken,
} from "@/lib/verification-token";
import { Package, Eye, EyeOff, CheckCircle2, ArrowLeft, Loader2, XCircle } from "lucide-react";
import uiScreenshot from "@/assets/ui-screenshot-dashboard-v2.png";
import { useTranslation, Trans } from "react-i18next";
import { LanguageSelector } from "@/components/shared/LanguageSelector";

export const Route = createFileRoute("/register")({
  component: RegisterPage,
  head: () => ({
    meta: [{ title: "Register — Stockify" }],
  }),
});

function RegisterPage() {
  const { t } = useTranslation("auth");
  const navigate = useNavigate();
  const [draft] = useState(() => readRegisterFormDraft());
  const [fullName, setFullName] = useState(draft.fullName ?? "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Clear temporary storage once draft has been restored into state
    clearRegisterFormDraft();
  }, []);

  const passwordRules = [
    { label: t("register.passwordRules.length"), test: (p: string) => p.length >= 8 },
    { label: t("register.passwordRules.number"), test: (p: string) => /\d/.test(p) },
    { label: t("register.passwordRules.uppercase"), test: (p: string) => /[A-Z]/.test(p) },
  ];

  const allRulesPassed = passwordRules.every((rule) => rule.test(password));
  const passwordsMatch = password !== "" && password === confirmPassword;

  // Mapping API errors to translation keys
  const getErrorMessage = (errStr: string) => {
    const lower = errStr.toLowerCase();
    if (lower.includes("already registered") || lower.includes("already exists")) return t("errors.userAlreadyExists");
    if (lower.includes("weak password")) return t("errors.weakPassword");
    return t("errors.default");
  };

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!allRulesPassed) {
      setError("Please ensure your password meets all requirements.");
      return;
    }

    if (!passwordsMatch) {
      setError("Passwords do not match.");
      return;
    }

    if (!acceptedTerms) {
      setError("You must accept the terms and conditions.");
      return;
    }

    setLoading(true);

    try {
      saveRegisterFormDraft({ fullName });

      // Cross-browser verification tracking: the hash travels with the signup and the
      // database trigger records it in the same transaction as the new user.
      let rawToken: string | null = null;
      let tokenHash: string | undefined;
      try {
        rawToken = generateVerificationToken() || null;
        if (rawToken) tokenHash = await hashVerificationToken(rawToken);
      } catch (trackingErr) {
        // Ignore tracking errors to not block the signup
        rawToken = null;
        tokenHash = undefined;
        console.error("Failed to setup cross-browser verification tracking", trackingErr);
      }

      const data = await signUp(email, password, fullName, tokenHash);

      // An existing email returns an obfuscated user without identities: no tracking row exists.
      if (rawToken && tokenHash && data.user?.identities?.length) {
        saveVerificationToken(rawToken);
      }

      navigate({ to: "/verify-email", search: { email } });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to create account.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen bg-background">
      {/* ── Left Panel (Visual) ────────────────────── */}
      <div className="hidden lg:flex lg:w-1/2 flex-col justify-between bg-primary p-12 xl:p-16 text-primary-foreground relative overflow-hidden">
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
            {t("register.visualTitle")}
          </h1>
          
          <ul className="space-y-5 text-primary-foreground/90 text-lg">
            {[
              t("register.visualFeatures.free"),
              t("register.visualFeatures.noCreditCard"),
              t("register.visualFeatures.setup"),
              t("register.visualFeatures.invite"),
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
            <h2 className="text-3xl font-semibold tracking-tight text-foreground">{t("register.title")}</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {t("register.subtitle")}
            </p>
          </div>

          <div className="mt-10">
            <form className="space-y-6" onSubmit={handleSubmit}>
              
              <div aria-live="polite" aria-atomic="true">
                {error && (
                  <div className="rounded-lg bg-destructive/10 p-4 text-sm text-destructive border border-destructive/20 mb-6">
                    <p className="font-semibold mb-1">{t("register.registrationFailed")}</p>
                    <p>{error === "Passwords do not match." ? t("register.passwordsDoNotMatch") : error === "You must accept the terms and conditions." ? error : getErrorMessage(error)}</p>
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="fullName">{t("register.fullNameLabel")}</Label>
                    <Input
                      id="fullName"
                      type="text"
                      value={fullName}
                      onChange={(event) => setFullName(event.target.value)}
                      placeholder={t("register.fullNamePlaceholder")}
                      required
                      disabled={loading}
                      autoFocus
                      className="h-11"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="email">{t("register.emailLabel")}</Label>
                    <Input
                      id="email"
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder={t("register.emailPlaceholder")}
                      required
                      disabled={loading}
                      className="h-11"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="password">{t("register.passwordLabel")}</Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder={t("register.passwordPlaceholder")}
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
                  
                  {password.length > 0 && (
                    <ul className="mt-2 space-y-1.5 text-xs">
                      {passwordRules.map((rule) => {
                        const passed = rule.test(password);
                        return (
                          <li key={rule.label} className={`flex items-center gap-2 ${passed ? "text-stock-healthy" : "text-muted-foreground"}`}>
                            {passed ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5 opacity-50" />}
                            <span>{rule.label}</span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="confirmPassword">{t("register.confirmPasswordLabel")}</Label>
                  <Input
                    id="confirmPassword"
                    type={showPassword ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    placeholder={t("register.confirmPasswordPlaceholder")}
                    required
                    disabled={loading}
                    className="h-11"
                  />
                  {confirmPassword.length > 0 && (
                    <p className={`text-xs mt-1 ${passwordsMatch ? "text-stock-healthy" : "text-destructive"}`}>
                      {passwordsMatch ? t("register.passwordsMatch") : t("register.passwordsDoNotMatch")}
                    </p>
                  )}
                </div>
                
                <div className="flex items-start gap-2 pt-2">
                  <Checkbox 
                    id="terms" 
                    checked={acceptedTerms}
                    onCheckedChange={(checked) => setAcceptedTerms(checked as boolean)}
                    disabled={loading}
                    className="mt-1"
                  />
                  <Label htmlFor="terms" className="text-sm font-normal text-muted-foreground leading-snug">
                    <Trans i18nKey="register.termsText" ns="auth">
                      I agree to the <span className="font-medium text-foreground">Terms of Service</span> and <span className="font-medium text-foreground">Privacy Policy</span>.
                    </Trans>
                  </Label>
                </div>
              </div>

              <Button type="submit" className="w-full h-11 text-base" disabled={loading}>
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {t("register.submit")}
              </Button>
            </form>

            <div className="mt-8 text-center text-sm text-muted-foreground">
              {t("register.hasAccount")}{" "}
              <Link to="/login" className="font-semibold text-primary hover:underline underline-offset-4">
                {t("register.signIn")}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
