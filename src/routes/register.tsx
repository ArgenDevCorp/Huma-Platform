import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { AuthLayout } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FormEvent } from "react";
import { translate, useT } from "@/lib/i18n";

export const Route = createFileRoute("/register")({
  head: () =>
    humaHead(translate("auth.register.metaTitle"), translate("auth.register.metaDescription")),
  component: Register,
});

function Register() {
  const { t } = useT();
  const navigate = useNavigate();
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    navigate({ to: "/dashboard" });
  };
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
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="first">{t("auth.fields.firstName")}</Label>
            <Input id="first" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="last">{t("auth.fields.lastName")}</Label>
            <Input id="last" required />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="company">{t("auth.fields.company")}</Label>
          <Input id="company" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">{t("auth.fields.corporateEmail")}</Label>
          <Input id="email" type="email" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">{t("auth.fields.password")}</Label>
          <Input id="password" type="password" required />
        </div>
        <Button type="submit" className="w-full">
          {t("auth.register.submit")}
        </Button>
      </form>
    </AuthLayout>
  );
}
