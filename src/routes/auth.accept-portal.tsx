import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AuthLayout } from "@/components/auth-layout";
import { AuthTurnstile, useAuthCaptchaSiteKey } from "@/components/auth-turnstile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { translate, useT } from "@/lib/i18n";
import { humaHead } from "@/lib/page-head";
import { SsoButtons } from "@/components/auth/sso-buttons";
import { acceptPortalInvitationFn, previewPortalInvitationFn } from "@/lib/portal-auth.functions";

export const Route = createFileRoute("/auth/accept-portal")({
  head: () => humaHead(translate("portal.accept.metaTitle"), translate("portal.accept.metaTitle")),
  validateSearch: (search: Record<string, unknown>): { token?: string } => ({
    token: typeof search.token === "string" ? search.token : undefined,
  }),
  loaderDeps: ({ search }) => ({ token: search.token }),
  loader: async ({ deps }) =>
    deps.token ? await previewPortalInvitationFn({ data: { token: deps.token } }) : null,
  component: AcceptPortal,
});

const MIN_PASSWORD = 8;

function AcceptPortal() {
  const { t } = useT();
  const navigate = useNavigate();
  const preview = Route.useLoaderData();
  const { token } = Route.useSearch();
  const [firstName, setFirstName] = useState(preview?.status === "ok" ? preview.firstName : "");
  const [lastName, setLastName] = useState(preview?.status === "ok" ? preview.lastName : "");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [captchaNeeded, setCaptchaNeeded] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);
  const [existingAccount, setExistingAccount] = useState(false);
  const siteKey = useAuthCaptchaSiteKey(captchaNeeded);

  if (!token || !preview || preview.status !== "ok") {
    const limited = preview?.status === "rate_limited";
    return (
      <AuthLayout
        title={t(limited ? "portal.accept.rateLimitedTitle" : "portal.accept.invalidTitle")}
        subtitle={t(limited ? "portal.accept.rateLimitedBody" : "portal.accept.invalidBody")}
      >
        <Button asChild className="w-full">
          <Link to="/login">{t("auth.forgotPassword.backToLogin")}</Link>
        </Button>
      </AuthLayout>
    );
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < MIN_PASSWORD) {
      toast.error(t("auth.errors.passwordTooShort", { min: MIN_PASSWORD }));
      return;
    }
    setSubmitting(true);
    try {
      const result = await acceptPortalInvitationFn({
        data: {
          token,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          password,
          captchaToken: captchaToken || undefined,
        },
      });
      if (!result.ok) {
        if (result.captcha) setCaptchaNeeded(true);
        setCaptchaReset((n) => n + 1);
        if (result.error === "existing_account_password") setExistingAccount(true);
        toast.error(t(`portal.accept.errors.${result.error}`));
        return;
      }
      await navigate({ to: "/portal", replace: true });
    } catch {
      toast.error(t("auth.errors.generic"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title={t("portal.accept.title", { org: preview.organizationName })}
      subtitle={t("portal.accept.subtitle", { email: preview.email })}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="first" required>
              {t("auth.fields.firstName")}
            </Label>
            <Input
              id="first"
              required
              autoComplete="given-name"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="last" required>
              {t("auth.fields.lastName")}
            </Label>
            <Input
              id="last"
              required
              autoComplete="family-name"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">{t("portal.accept.email")}</Label>
          <Input id="email" type="email" value={preview.email} readOnly disabled />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password" required>
            {t("auth.fields.password")}
          </Label>
          <Input
            id="password"
            type="password"
            required
            minLength={MIN_PASSWORD}
            autoComplete={existingAccount ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            {t(existingAccount ? "portal.accept.existingHint" : "portal.accept.passwordHint")}
          </p>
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
          {t("portal.accept.submit")}
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          {t("portal.accept.privacyPrefix")}{" "}
          <Link to="/privacy" className="underline">
            {t("portal.accept.privacyLink")}
          </Link>
        </p>
      </form>
      <div className="mt-4">
        <SsoButtons
          intent="accept_portal"
          inviteToken={token}
          showDivider
          names={() =>
            firstName.trim() && lastName.trim()
              ? { firstName: firstName.trim(), lastName: lastName.trim() }
              : null
          }
        />
      </div>
    </AuthLayout>
  );
}
