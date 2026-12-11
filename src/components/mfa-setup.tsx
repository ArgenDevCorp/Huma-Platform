/**
 * TOTP enrollment and code entry (B10 A4). Shared by the login step and "Mi cuenta".
 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n";
import { mfaEnrollFn, mfaVerifyFn } from "@/lib/auth.functions";

type Verified = { to: string };

/** Asks for a 6-digit code and verifies it against `factorId`. */
export function MfaCodeForm({
  factorId,
  redirect,
  submitLabel,
  onVerified,
}: {
  factorId: string;
  redirect?: string;
  submitLabel?: string;
  onVerified: (result: Verified) => void | Promise<void>;
}) {
  const { t } = useT();
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = code.replace(/\s/g, "");
    if (!/^\d{6}$/.test(clean)) {
      toast.error(t("auth.mfa.errors.invalid_code"));
      return;
    }
    setSubmitting(true);
    try {
      const result = await mfaVerifyFn({ data: { factorId, code: clean, redirect } });
      if (!result.ok) {
        setCode("");
        toast.error(t(`auth.mfa.errors.${result.error}`));
        return;
      }
      await onVerified({ to: result.to });
    } catch {
      toast.error(t("auth.mfa.errors.failed"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="mfa-code" required>
          {t("auth.mfa.codeLabel")}
        </Label>
        <Input
          id="mfa-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]*"
          maxLength={7}
          placeholder="123456"
          required
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
      </div>
      <Button type="submit" className="w-full" disabled={submitting}>
        {submitLabel ?? t("auth.mfa.verify")}
      </Button>
    </form>
  );
}

/** Creates a TOTP factor, shows its QR and secret, and verifies the first code. */
export function MfaEnrollForm({
  redirect,
  autoStart = false,
  onVerified,
}: {
  redirect?: string;
  autoStart?: boolean;
  onVerified: (result: Verified) => void | Promise<void>;
}) {
  const { t } = useT();
  const [factor, setFactor] = useState<{ id: string; qrCode: string; secret: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const started = useRef(false);

  const start = async () => {
    setLoading(true);
    try {
      const result = await mfaEnrollFn();
      if (!result.ok) {
        toast.error(t(`auth.mfa.errors.${result.error}`));
        return;
      }
      setFactor({ id: result.factorId, qrCode: result.qrCode, secret: result.secret });
    } catch {
      toast.error(t("auth.mfa.errors.failed"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!autoStart || started.current) return;
    started.current = true;
    void start();
    // Runs once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!factor) {
    return (
      <Button type="button" onClick={start} disabled={loading}>
        {t("auth.mfa.start")}
      </Button>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{t("auth.mfa.enrollStep1")}</p>
      <div className="flex justify-center rounded-md bg-white p-3">
        <img src={factor.qrCode} alt="" width={180} height={180} />
      </div>
      <div className="space-y-1">
        <p className="text-xs text-muted-foreground">{t("auth.mfa.enrollManual")}</p>
        <code className="block break-all rounded bg-muted px-2 py-1 text-xs">{factor.secret}</code>
      </div>
      <p className="text-sm text-muted-foreground">{t("auth.mfa.enrollStep2")}</p>
      <MfaCodeForm factorId={factor.id} redirect={redirect} onVerified={onVerified} />
    </div>
  );
}
