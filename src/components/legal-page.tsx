import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { HumaLogo } from "@/components/huma-logo";
import { useT } from "@/lib/i18n";

// Legal pages (Privacy, Terms, Security). Base text: review it with legal counsel
// before using it with customers.
export const LEGAL_UPDATED = "30/10/2026";
// Same date as LEGAL_UPDATED, used to format it in the active language.
const LEGAL_UPDATED_DATE = new Date(2026, 9, 30);
export const LEGAL_CONTACT = "opsbyhuma@gmail.com";

export function LegalPage({
  title,
  intro,
  updated: updatedDate = LEGAL_UPDATED_DATE,
  children,
}: {
  title: string;
  intro: string;
  /** Last update of this page, when it differs from the shared LEGAL_UPDATED. */
  updated?: Date;
  children: ReactNode;
}) {
  const { t, lang } = useT();
  const updated = updatedDate.toLocaleDateString(lang === "en" ? "en-US" : "es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-5">
          <Link to="/" aria-label={t("legal.layout.homeAriaLabel")}>
            <HumaLogo size="sm" />
          </Link>
          <nav className="flex gap-5 text-sm text-muted-foreground">
            <Link
              to="/privacy"
              className="hover:text-foreground"
              activeProps={{ className: "font-semibold text-foreground" }}
            >
              {t("legal.layout.navPrivacy")}
            </Link>
            <Link
              to="/terms"
              className="hover:text-foreground"
              activeProps={{ className: "font-semibold text-foreground" }}
            >
              {t("legal.layout.navTerms")}
            </Link>
            <Link
              to="/security"
              className="hover:text-foreground"
              activeProps={{ className: "font-semibold text-foreground" }}
            >
              {t("legal.layout.navSecurity")}
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-6 py-14">
        <h1 className="text-5xl">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("legal.layout.lastUpdated")} {updated}
        </p>
        <p className="mt-6 text-lg leading-relaxed">{intro}</p>
        <div className="mt-10 space-y-8 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-extrabold [&_li]:leading-relaxed [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
          {children}
        </div>
        <p className="mt-14 border-t border-border pt-6 text-sm text-muted-foreground">
          {t("legal.layout.questionsPrefix")}{" "}
          <a className="font-medium text-primary hover:underline" href={`mailto:${LEGAL_CONTACT}`}>
            {LEGAL_CONTACT}
          </a>
          .
        </p>
      </main>
    </div>
  );
}
