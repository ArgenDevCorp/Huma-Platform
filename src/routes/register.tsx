import { createFileRoute, Link } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { AuthLayout } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { translate, useT } from "@/lib/i18n";

export const Route = createFileRoute("/register")({
  head: () =>
    humaHead(translate("auth.register.metaTitle"), translate("auth.register.metaDescription")),
  component: Register,
});

// Accounts are created only by accepting an invitation (sign-ups are disabled in
// Supabase Auth), so this page explains how to get access instead of a form.
function Register() {
  const { t } = useT();
  return (
    <AuthLayout
      title={t("auth.register.title")}
      subtitle={t("auth.register.subtitle")}
      footer={
        <>
          {t("auth.register.haveAccount")}{" "}
          <Link to="/login" className="font-medium text-primary hover:underline">
            {t("auth.register.signIn")}
          </Link>
        </>
      }
    >
      <div className="space-y-4">
        <p className="rounded-lg border border-border bg-muted/40 p-4 text-sm">
          {t("auth.register.body")}
        </p>
        <Button asChild className="w-full">
          <Link to="/" hash="contact">
            {t("auth.register.contact")}
          </Link>
        </Button>
        <Button asChild variant="outline" className="w-full">
          <Link to="/login">{t("auth.register.signIn")}</Link>
        </Button>
      </div>
    </AuthLayout>
  );
}
