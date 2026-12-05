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
import { loginFn } from "@/lib/auth.functions";

export const Route = createFileRoute("/login")({
  head: () => humaHead(translate("auth.login.metaTitle"), translate("auth.login.metaDescription")),
  // The redirect target is re-validated on the server (same-origin paths only).
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
  }),
  component: Login,
});

const EMAIL_KEY = "huma-saved-email";

const GREETING_KEYS = {
  morning: "auth.login.greetingMorning",
  afternoon: "auth.login.greetingAfternoon",
  evening: "auth.login.greetingEvening",
} as const;

function Login() {
  const { t } = useT();
  const navigate = useNavigate();
  const { redirect } = Route.useSearch();
  const [submitting, setSubmitting] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [greeting, setGreeting] = useState<{
    textKey: keyof typeof GREETING_KEYS;
    icon: "sun" | "moon";
  } | null>(null);

  useEffect(() => {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) setGreeting({ textKey: "morning", icon: "sun" });
    else if (hour >= 12 && hour < 20) setGreeting({ textKey: "afternoon", icon: "sun" });
    else setGreeting({ textKey: "evening", icon: "moon" });
    try {
      const saved = localStorage.getItem(EMAIL_KEY);
      if (saved) setEmail(saved);
    } catch {}
  }, []);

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
      const result = await loginFn({ data: { email: key, password, redirect } });
      if (!result.ok) {
        toast.error(t(`auth.login.errors.${result.error}`));
        return;
      }
      try {
        localStorage.setItem(EMAIL_KEY, key);
      } catch {}
      await navigate({ href: result.to, replace: true });
    } catch {
      toast.error(t("auth.errors.generic"));
    } finally {
      setSubmitting(false);
    }
  };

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
          <Label htmlFor="email">{t("auth.fields.corporateEmail")}</Label>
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
            <Label htmlFor="password">{t("auth.fields.password")}</Label>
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
        <Button type="submit" className="w-full" disabled={submitting}>
          {t("auth.login.submit")}
        </Button>
      </form>
    </AuthLayout>
  );
}
