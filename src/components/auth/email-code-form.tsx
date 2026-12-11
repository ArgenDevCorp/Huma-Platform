/**
 * B21 T13: sign-in with an emailed 6-digit code. Sending always asks for Turnstile (when it is
 * configured); verifying asks for it after failures. The answer never says whether the account
 * exists.
 */
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthTurnstile, useAuthCaptchaSiteKey } from "@/components/auth-turnstile";
import { requestEmailCodeFn, verifyEmailCodeFn } from "@/lib/email-code.functions";
import { useT } from "@/lib/i18n";

export function EmailCodeForm(props: {
  initialEmail: string;
  redirect?: string;
  onSignedIn: (to: string) => Promise<void> | void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const [email, setEmail] = useState(props.initialEmail);
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const siteKey = useAuthCaptchaSiteKey(true);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);
  const [verifyCaptcha, setVerifyCaptcha] = useState(false);

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    try {
      const r = await requestEmailCodeFn({
        data: { email: email.trim(), captchaToken: captchaToken || undefined },
      });
      setCaptchaReset((n) => n + 1);
      setCaptchaToken("");
      if (!r.ok) {
        toast.error(t(`emailCode.errors.${r.error}`));
        return;
      }
      setSent(true);
      toast.success(t("emailCode.sent"));
    } catch {
      toast.error(t("emailCode.errors.failed"));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await verifyEmailCodeFn({
        data: {
          email: email.trim(),
          code: code.trim(),
          redirect: props.redirect,
          captchaToken: captchaToken || undefined,
        },
      });
      if (!r.ok) {
        if (r.captcha) setVerifyCaptcha(true);
        setCaptchaReset((n) => n + 1);
        setCaptchaToken("");
        toast.error(t(`emailCode.errors.${r.error}`));
        return;
      }
      await props.onSignedIn(r.to);
    } catch {
      toast.error(t("emailCode.errors.failed"));
    } finally {
      setBusy(false);
    }
  };

  const showCaptcha = !!siteKey && (!sent || verifyCaptcha);

  return (
    <div className="space-y-4">
      {!sent ? (
        <form onSubmit={send} className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="code-email" required>
              {t("auth.fields.corporateEmail")}
            </Label>
            <Input
              id="code-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">{t("emailCode.emailHint")}</p>
          </div>
          {showCaptcha && siteKey ? (
            <AuthTurnstile siteKey={siteKey} resetKey={captchaReset} onToken={setCaptchaToken} />
          ) : null}
          <Button type="submit" className="w-full" disabled={busy || (!!siteKey && !captchaToken)}>
            {t("emailCode.send")}
          </Button>
        </form>
      ) : (
        <form onSubmit={verify} className="space-y-3">
          <p className="text-sm text-muted-foreground">{t("emailCode.sent")}</p>
          <div className="space-y-2">
            <Label htmlFor="code-value" required>
              {t("emailCode.codeLabel")}
            </Label>
            <Input
              id="code-value"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            />
          </div>
          {showCaptcha && siteKey ? (
            <AuthTurnstile siteKey={siteKey} resetKey={captchaReset} onToken={setCaptchaToken} />
          ) : null}
          <Button type="submit" className="w-full" disabled={busy || code.length !== 6}>
            {t("emailCode.verify")}
          </Button>
          <button
            type="button"
            className="w-full text-center text-xs text-muted-foreground hover:text-foreground"
            onClick={() => {
              setSent(false);
              setCode("");
            }}
          >
            {t("emailCode.resend")}
          </button>
        </form>
      )}
      <button
        type="button"
        onClick={props.onCancel}
        className="w-full text-center text-xs text-muted-foreground hover:text-foreground"
      >
        {t("emailCode.usePassword")}
      </button>
    </div>
  );
}
