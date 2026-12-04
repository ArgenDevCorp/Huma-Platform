import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { HumaIsotype, HumaLogo } from "@/components/huma-logo";
import { HandUnderline } from "@/components/brand";
import { useT } from "@/lib/i18n";

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
  greeting,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
  greeting?: ReactNode;
}) {
  const { t } = useT();
  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-2">
      {/* Left — form on cream */}
      <div className="relative flex flex-col justify-between gap-10 px-8 py-10">
        <div className="flex items-center">
          <Link to="/" className="flex items-center" aria-label={t("auth.layout.homeAriaLabel")}>
            <HumaLogo size="md" />
          </Link>
        </div>
        <div className="mx-auto w-full max-w-sm">
          {greeting}
          <h1 className="text-5xl sm:text-6xl">{title}</h1>
          <p className="mt-3 text-base text-muted-foreground">{subtitle}</p>
          <div className="mt-10">{children}</div>
          {footer && <div className="mt-6 text-center text-sm text-muted-foreground">{footer}</div>}
          {/* There are no real accounts yet: we say so, so nobody waits for an email or a sign-up. */}
          <p className="mt-6 rounded-xl border border-dashed border-ciruela/30 bg-celeste/20 px-4 py-3 text-xs leading-relaxed text-foreground/80">
            <b>{t("auth.layout.demoModeLabel")}</b> {t("auth.layout.demoModeText")}
          </p>
        </div>
        <p className="text-xs text-muted-foreground">{t("auth.layout.copyright")}</p>
      </div>

      {/* Right — institutional piece: lime background with the H Union, like the brief's cover */}
      <div className="relative hidden overflow-hidden bg-lima text-ciruela lg:flex lg:flex-col lg:justify-between lg:p-12">
        <p className="text-xs font-semibold uppercase tracking-[0.28em]">
          {t("auth.layout.eyebrow")}
        </p>
        <HumaIsotype variant="primary" className="mx-auto h-72 w-72 xl:h-80 xl:w-80" />
        <div>
          <p className="max-w-md font-display text-4xl font-extrabold leading-[1.05] tracking-tight">
            {t("auth.layout.taglineBefore")}{" "}
            <span className="relative inline-block">
              {t("auth.layout.taglineHighlight")}
              <HandUnderline className="absolute -bottom-3 left-0 h-4 w-full text-rosa" />
            </span>
            {t("auth.layout.taglineAfter")}
          </p>
        </div>
      </div>
    </div>
  );
}
