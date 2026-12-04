import { createFileRoute, Link } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { AuthLayout } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useState, type FormEvent } from "react";
import { translate, useT } from "@/lib/i18n";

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
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSent(true);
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
            <Label htmlFor="email">{t("auth.fields.corporateEmail")}</Label>
            <Input id="email" type="email" required />
          </div>
          <Button type="submit" className="w-full">
            {t("auth.forgotPassword.submit")}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
