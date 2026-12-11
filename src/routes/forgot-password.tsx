import { createFileRoute, Link } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { AuthLayout } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useState, type FormEvent } from "react";
import { translate, useT } from "@/lib/i18n";
import { toast } from "sonner";
import { requestPasswordResetFn } from "@/lib/auth.functions";
import { AuthTurnstile, useAuthCaptchaSiteKey } from "@/components/auth-turnstile";

export const Route = createFileRoute("/forgot-password")({
  head: () =>
    humaHead(
      translate("auth.forgotPassword.metaTitle"),
      translate("auth.forgotPassword.metaDescription"),
    ),
  component: Forgot,
});

function Forgot() {
  const { t } = useT();
  const [sent, setSent] = useState(false);
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // Turnstile is always required here when configured (B10 A3); null = not configured.
  const siteKey = useAuthCaptchaSiteKey(true);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);
  // Always shows the same confirmation, whether or not the account exists. Only limit and
  // captcha errors (which never depend on the account) are reported.
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const result = await requestPasswordResetFn({
        data: { email: email.trim().toLowerCase(), captchaToken: captchaToken || undefined },
      });
      if (!result.ok) {
        setCaptchaReset((n) => n + 1);
        toast.error(t(`auth.forgotPassword.errors.${result.error}`));
        return;
      }
      setSent(true);
    } catch {
      setSent(true);
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <AuthLayout
      title={t("auth.forgotPassword.title")}
      subtitle={t("auth.forgotPassword.subtitle")}
      footer={
        <>
          {t("auth.forgotPassword.remembered")}{" "}
          <Link to="/login" className="font-medium text-primary hover:underline">
            {t("auth.forgotPassword.backToLogin")}
          </Link>
        </>
      }
    >
      {sent ? (
        <div className="rounded-lg border border-border bg-muted/40 p-4 text-sm">
          {t("auth.forgotPassword.sentMessage")}
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email" required>
              {t("auth.fields.corporateEmail")}
            </Label>
            <Input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          {siteKey ? (
            <AuthTurnstile siteKey={siteKey} resetKey={captchaReset} onToken={setCaptchaToken} />
          ) : null}
          <Button
            type="submit"
            className="w-full"
            disabled={submitting || siteKey === undefined || (!!siteKey && !captchaToken)}
          >
            {t("auth.forgotPassword.submit")}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
