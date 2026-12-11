import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { AuthLayout } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEffect, useState, type FormEvent } from "react";
import { Sun, Moon } from "lucide-react";
import { toast } from "sonner";
import { translate, useT } from "@/lib/i18n";
import { getLoginMethodsFn, getMfaStatusFn, loginFn, logoutFn } from "@/lib/auth.functions";
import { EmailCodeForm } from "@/components/auth/email-code-form";
import { MfaCodeForm, MfaEnrollForm } from "@/components/mfa-setup";
import { AuthTurnstile, useAuthCaptchaSiteKey } from "@/components/auth-turnstile";
import { PasskeySignInButton } from "@/components/auth/passkey-sign-in-button";
import { SsoButtons } from "@/components/auth/sso-buttons";

export const Route = createFileRoute("/login")({
  head: () => humaHead(translate("auth.login.metaTitle"), translate("auth.login.metaDescription")),
  // The redirect target is re-validated on the server (same-origin paths only).
  validateSearch: (search: Record<string, unknown>): { redirect?: string; error?: string } => ({
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
    // B21: error code coming back from the OAuth callback (only known codes are shown).
    error: typeof search.error === "string" ? search.error.slice(0, 40) : undefined,
  }),
  component: Login,
});

const EMAIL_KEY = "huma-saved-email";

const CALLBACK_ERRORS = new Set([
  "sso_failed",
  "sso_no_account",
  "email_mismatch",
  "email_unverified",
  "personal_account",
  "no_access",
  "invalid_invitation",
  "already_member",
  "sso_tenant_mismatch",
  "method_disabled",
]);

const GREETING_KEYS = {
  morning: "auth.login.greetingMorning",
  afternoon: "auth.login.greetingAfternoon",
  evening: "auth.login.greetingEvening",
} as const;

function Login() {
  const { t } = useT();
  const navigate = useNavigate();
  const { redirect, error: callbackError } = Route.useSearch();
  const [submitting, setSubmitting] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // Turnstile appears once the server says so (third failed attempt, B10 A3).
  const [captchaNeeded, setCaptchaNeeded] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);
  const siteKey = useAuthCaptchaSiteKey(captchaNeeded);
  // Second step (B10 A4): TOTP challenge, or forced enrollment for owners/admins.
  // B21 part C: or the SSO step of an organization that requires it.
  const [mfa, setMfa] = useState<PendingStep>(null);
  // B21 T13: email code sign-in, only when AUTH_METHODS includes email_code.
  const [codeEnabled, setCodeEnabled] = useState(false);
  const [codeMode, setCodeMode] = useState(false);
  const [greeting, setGreeting] = useState<{
    textKey: keyof typeof GREETING_KEYS;
    icon: "sun" | "moon";
  } | null>(null);

  useEffect(() => {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) setGreeting({ textKey: "morning", icon: "sun" });
    else if (hour >= 12 && hour < 20) setGreeting({ textKey: "afternoon", icon: "sun" });
    else setGreeting({ textKey: "evening", icon: "moon" });
    if (callbackError && CALLBACK_ERRORS.has(callbackError)) {
      toast.error(t(`sso.errors.${callbackError}`));
    }
    getLoginMethodsFn()
      .then((r) => setCodeEnabled(r.methods.includes("email_code")))
      .catch(() => {});
    try {
      const saved = localStorage.getItem(EMAIL_KEY);
      if (saved) setEmail(saved);
    } catch {}
    // A signed-in session sent back here by the guard still owes the MFA step; one that owes
    // nothing and has somewhere to go goes straight on (B21 decision 2). A session without
    // access (suspended membership) stays here: forwarding it would bounce back from the guard.
    getMfaStatusFn()
      .then((status) => {
        if (!status.signedIn) return;
        const pending = pendingMfa(status.step, status.factorId, status.ssoProviders);
        if (pending) setMfa(pending);
        else if (status.home) {
          void navigate({ href: localPath(redirect, status.home), replace: true });
        }
      })
      .catch(() => {});
    // Runs once on mount, like the rest of this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goOn = async (to: string) => {
    await navigate({ href: to, replace: true });
  };

  /** After a passkey sign-in (aal1): same second step as with the password. */
  const afterPasskey = async (to: string) => {
    const status = await getMfaStatusFn();
    const pending = status.signedIn
      ? pendingMfa(status.step, status.factorId, status.ssoProviders)
      : null;
    if (pending) {
      setMfa(pending);
      return;
    }
    await navigate({ href: to, replace: true });
  };

  const switchAccount = async () => {
    try {
      await logoutFn();
    } catch {}
    setMfa(null);
    setPassword("");
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const key = email.trim().toLowerCase();
    if (!key || !password) return;
    if (password.length < 6) {
      toast.error(t("auth.login.passwordTooShort"));
      return;
    }
    setSubmitting(true);
    try {
      const result = await loginFn({
        data: { email: key, password, redirect, captchaToken: captchaToken || undefined },
      });
      if (!result.ok) {
        if (result.captcha) setCaptchaNeeded(true);
        setCaptchaReset((n) => n + 1);
        toast.error(t(`auth.login.errors.${result.error}`));
        return;
      }
      try {
        localStorage.setItem(EMAIL_KEY, key);
      } catch {}
      const status = await getMfaStatusFn();
      const pending = status.signedIn
        ? pendingMfa(status.step, status.factorId, status.ssoProviders)
        : null;
      if (pending) {
        setMfa(pending);
        return;
      }
      await navigate({ href: result.to, replace: true });
    } catch {
      toast.error(t("auth.errors.generic"));
    } finally {
      setSubmitting(false);
    }
  };

  if (mfa?.step === "sso") {
    return (
      <AuthLayout title={t("sso.policy.stepTitle")} subtitle={t("sso.policy.stepSubtitle")}>
        <div className="space-y-4">
          {mfa.providers.length > 0 ? (
            <SsoButtons intent="login" redirect={redirect} only={mfa.providers} />
          ) : (
            <p className="text-sm text-muted-foreground">{t("sso.policy.stepNoProvider")}</p>
          )}
          <button
            type="button"
            onClick={switchAccount}
            className="w-full text-center text-xs text-muted-foreground hover:text-foreground"
          >
            {t("auth.mfa.useOtherAccount")}
          </button>
        </div>
      </AuthLayout>
    );
  }

  if (mfa) {
    return (
      <AuthLayout
        title={t(mfa.step === "challenge" ? "auth.mfa.challengeTitle" : "auth.mfa.enrollTitle")}
        subtitle={t(
          mfa.step === "challenge" ? "auth.mfa.challengeSubtitle" : "auth.mfa.enrollSubtitle",
        )}
      >
        <div className="space-y-4">
          {mfa.step === "challenge" ? (
            <MfaCodeForm
              factorId={mfa.factorId}
              redirect={redirect}
              onVerified={({ to }) => goOn(to)}
            />
          ) : (
            <MfaEnrollForm
              redirect={redirect}
              autoStart
              onVerified={({ to }) => {
                toast.success(t("auth.mfa.enrolled"));
                return goOn(to);
              }}
            />
          )}
          <button
            type="button"
            onClick={switchAccount}
            className="w-full text-center text-xs text-muted-foreground hover:text-foreground"
          >
            {t("auth.mfa.useOtherAccount")}
          </button>
        </div>
      </AuthLayout>
    );
  }

  if (codeMode) {
    return (
      <AuthLayout title={t("emailCode.title")} subtitle={t("emailCode.emailHint")}>
        <EmailCodeForm
          initialEmail={email}
          redirect={redirect}
          onSignedIn={afterPasskey}
          onCancel={() => setCodeMode(false)}
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title={t("auth.login.title")}
      subtitle={t("auth.login.subtitle")}
      greeting={
        greeting ? (
          <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            {greeting.icon === "sun" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            {t(GREETING_KEYS[greeting.textKey])}
          </p>
        ) : null
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email" required>
            {t("auth.fields.corporateEmail")}
          </Label>
          <Input
            id="email"
            type="email"
            placeholder={t("auth.login.emailPlaceholder")}
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password" required>
              {t("auth.fields.password")}
            </Label>
            <Link
              to="/forgot-password"
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              {t("auth.login.forgotPassword")}
            </Link>
          </div>
          <Input
            id="password"
            type="password"
            placeholder="••••••••"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {captchaNeeded && siteKey ? (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">{t("auth.captcha.hint")}</p>
            <AuthTurnstile siteKey={siteKey} resetKey={captchaReset} onToken={setCaptchaToken} />
          </div>
        ) : null}
        <Button
          type="submit"
          className="w-full"
          disabled={submitting || (captchaNeeded && !!siteKey && !captchaToken)}
        >
          {t("auth.login.submit")}
        </Button>
      </form>
      <div className="mt-4">
        <PasskeySignInButton redirect={redirect} onSignedIn={afterPasskey} />
      </div>
      {codeEnabled ? (
        <div className="mt-3">
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => setCodeMode(true)}
          >
            {t("emailCode.useCode")}
          </Button>
        </div>
      ) : null}
      <div className="mt-3">
        <SsoButtons intent="login" redirect={redirect} />
      </div>
    </AuthLayout>
  );
}

type PendingStep =
  | { step: "challenge"; factorId: string }
  | { step: "enroll" }
  | { step: "sso"; providers: ("google" | "microsoft")[] }
  | null;

function pendingMfa(
  step: "ok" | "challenge" | "enroll" | "sso",
  factorId: string | null,
  providers: ("google" | "microsoft")[] = [],
): PendingStep {
  if (step === "challenge" && factorId) return { step: "challenge", factorId };
  if (step === "enroll") return { step: "enroll" };
  if (step === "sso") return { step: "sso", providers };
  return null;
}

/**
 * Client-side guard of the return path, same rules as `safeRedirect` on the server (the server
 * functions re-validate their own): same-origin absolute paths only, no "//host", no
 * backslashes and no control characters (browsers strip tabs and newlines, so "/<TAB>/host"
 * would become "//host").
 */
function localPath(target: string | undefined, fallback: string): string {
  if (!target || target.length > 2048 || !target.startsWith("/") || target.startsWith("//")) {
    return fallback;
  }
  for (let i = 0; i < target.length; i++) {
    const code = target.charCodeAt(i);
    if (code < 0x20 || code === 0x7f || code === 0x5c) return fallback;
  }
  try {
    const url = new URL(target, window.location.origin);
    if (url.origin !== window.location.origin) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
