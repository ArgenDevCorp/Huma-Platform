import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AuthLayout } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { acceptInvitationFn, getInvitationFn } from "@/lib/auth.functions";
import { translate, useT } from "@/lib/i18n";
import { humaHead } from "@/lib/page-head";

export const Route = createFileRoute("/auth/accept-invite")({
  head: () =>
    humaHead(translate("auth.acceptInvite.metaTitle"), translate("auth.acceptInvite.metaTitle")),
  validateSearch: (search: Record<string, unknown>): { token?: string } => ({
    token: typeof search.token === "string" ? search.token : undefined,
  }),
  loaderDeps: ({ search }) => ({ token: search.token }),
  loader: async ({ deps }) =>
    deps.token ? await getInvitationFn({ data: { token: deps.token } }) : null,
  component: AcceptInvite,
});

const MIN_PASSWORD = 8;

function AcceptInvite() {
  const { t } = useT();
  const navigate = useNavigate();
  const invitation = Route.useLoaderData();
  const { token } = Route.useSearch();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!invitation || !token) {
    return (
      <AuthLayout
        title={t("auth.acceptInvite.invalidTitle")}
        subtitle={t("auth.acceptInvite.invalidBody")}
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
      const result = await acceptInvitationFn({
        data: { token, firstName: firstName.trim(), lastName: lastName.trim(), password },
      });
      if (!result.ok) {
        toast.error(t(`auth.acceptInvite.errors.${result.error}`));
        return;
      }
      await navigate({ to: "/dashboard", replace: true });
    } catch {
      toast.error(t("auth.errors.generic"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title={t("auth.acceptInvite.title", { org: invitation.organizationName })}
      subtitle={t("auth.acceptInvite.subtitle", { email: invitation.email })}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="first">{t("auth.fields.firstName")}</Label>
            <Input
              id="first"
              required
              autoComplete="given-name"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="last">{t("auth.fields.lastName")}</Label>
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
          <Label htmlFor="email">{t("auth.fields.corporateEmail")}</Label>
          <Input id="email" type="email" value={invitation.email} readOnly disabled />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">{t("auth.fields.password")}</Label>
          <Input
            id="password"
            type="password"
            required
            minLength={MIN_PASSWORD}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">{t("auth.acceptInvite.passwordHint")}</p>
        </div>
        <Button type="submit" className="w-full" disabled={submitting}>
          {t("auth.acceptInvite.submit")}
        </Button>
      </form>
    </AuthLayout>
  );
}
