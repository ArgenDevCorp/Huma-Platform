import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AuthLayout } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { resetPasswordFn } from "@/lib/auth.functions";
import { translate, useT } from "@/lib/i18n";
import { humaHead } from "@/lib/page-head";

export const Route = createFileRoute("/auth/reset-password")({
  head: () =>
    humaHead(translate("auth.resetPassword.metaTitle"), translate("auth.resetPassword.metaTitle")),
  validateSearch: (search: Record<string, unknown>): { token_hash?: string } => ({
    token_hash: typeof search.token_hash === "string" ? search.token_hash : undefined,
  }),
  component: ResetPassword,
});

const MIN_PASSWORD = 8;

type Recovery = { tokenHash?: string; accessToken?: string; refreshToken?: string };

/**
 * Recovery links arrive in one of two shapes:
 * - `?token_hash=...&type=recovery` (custom email template, preferred: verified server-side);
 * - `#access_token=...&refresh_token=...&type=recovery` (Supabase's default template).
 * The fragment is only readable in the browser, so it is forwarded once to the
 * server function and immediately removed from the address bar.
 * Supabase's default SMTP only delivers to the project team; real SMTP comes later.
 */
function ResetPassword() {
  const { t } = useT();
  const navigate = useNavigate();
  const { token_hash } = Route.useSearch();
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const [checked, setChecked] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const accessToken = hash.get("access_token") ?? undefined;
    const refreshToken = hash.get("refresh_token") ?? undefined;
    if (window.location.hash) {
      history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    if (token_hash) setRecovery({ tokenHash: token_hash });
    else if (accessToken && refreshToken) setRecovery({ accessToken, refreshToken });
    setChecked(true);
  }, [token_hash]);

  if (checked && !recovery) {
    return (
      <AuthLayout
        title={t("auth.resetPassword.invalidTitle")}
        subtitle={t("auth.resetPassword.invalidBody")}
      >
        <Button asChild className="w-full">
          <Link to="/forgot-password">{t("auth.resetPassword.requestNew")}</Link>
        </Button>
      </AuthLayout>
    );
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!recovery) return;
    if (password.length < MIN_PASSWORD) {
      toast.error(t("auth.errors.passwordTooShort", { min: MIN_PASSWORD }));
      return;
    }
    if (password !== confirm) {
      toast.error(t("auth.resetPassword.mismatch"));
      return;
    }
    setSubmitting(true);
    try {
      const result = await resetPasswordFn({ data: { ...recovery, password } });
      if (!result.ok) {
        toast.error(t(`auth.resetPassword.errors.${result.error}`));
        return;
      }
      toast.success(t("auth.resetPassword.done"));
      await navigate({ to: "/dashboard", replace: true });
    } catch {
      toast.error(t("auth.errors.generic"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout title={t("auth.resetPassword.title")} subtitle={t("auth.resetPassword.subtitle")}>
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="password" required>
            {t("auth.resetPassword.newPassword")}
          </Label>
          <Input
            id="password"
            type="password"
            required
            minLength={MIN_PASSWORD}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm-password" required>
            {t("auth.resetPassword.confirmPassword")}
          </Label>
          <Input
            id="confirm-password"
            type="password"
            required
            minLength={MIN_PASSWORD}
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </div>
        <Button type="submit" className="w-full" disabled={submitting || !recovery}>
          {t("auth.resetPassword.submit")}
        </Button>
      </form>
    </AuthLayout>
  );
}
