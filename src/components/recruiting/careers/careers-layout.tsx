import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import type { CareersSource } from "@/lib/recruiting/careers-seo";
import { parsePostingDescription } from "@/lib/recruiting/posting-format";
import type { PostingFactsSource } from "@/lib/recruiting/posting-facts";

/**
 * Company logo (B9, public org-branding bucket) or, without one or if it fails to load, the
 * square with the initial. Decorative: the company name is always written next to it.
 */
export function CompanyMark({
  company,
  logoUrl,
  size = "md",
}: {
  company: string;
  logoUrl?: string | null;
  size?: "md" | "lg";
}) {
  const [failed, setFailed] = useState(false);
  const box = size === "lg" ? "h-14 w-14 text-lg" : "h-10 w-10 text-sm";
  if (logoUrl && !failed)
    return (
      <span
        className={`grid shrink-0 place-items-center overflow-hidden rounded-lg border bg-white p-1 ${box}`}
      >
        <img
          src={logoUrl}
          alt=""
          className="max-h-full max-w-full object-contain"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      </span>
    );
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-lg bg-primary font-bold text-primary-foreground ${box}`}
    >
      {company.trim().charAt(0).toUpperCase()}
    </span>
  );
}

/** Public careers frame: company line on top, "Con tecnología de HUMA" at the bottom. */
export function CareersShell({
  company,
  logoUrl,
  orgSlug,
  source,
  wide = false,
  children,
}: {
  company?: string;
  logoUrl?: string | null;
  /** Makes the company line a link to its portal. */
  orgSlug?: string;
  /** Origin (?source=) kept on the link back to the portal (P0.7). */
  source?: CareersSource;
  /** Room for the posting's side card on desktop (P1 sección 3). */
  wide?: boolean;
  children: ReactNode;
}) {
  const { t } = useT();
  const width = wide ? "max-w-3xl lg:max-w-5xl" : "max-w-3xl";
  const brand = company && (
    <>
      <CompanyMark company={company} logoUrl={logoUrl} />
      <span className="truncate font-semibold">{company}</span>
    </>
  );
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      {company && (
        <header className="border-b bg-card">
          <div className={`mx-auto flex w-full ${width} items-center gap-3 px-5 py-3 sm:px-8`}>
            {orgSlug ? (
              <Link
                to="/careers/$orgSlug"
                params={{ orgSlug }}
                search={source ? { source } : {}}
                className="flex min-w-0 items-center gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {brand}
              </Link>
            ) : (
              <p className="flex min-w-0 items-center gap-3">{brand}</p>
            )}
          </div>
        </header>
      )}
      <main className={`mx-auto w-full ${width} flex-1 px-5 py-10 sm:px-8 sm:py-12`}>
        {children}
      </main>
      <footer className="py-6 text-center text-xs text-muted-foreground">
        {t("atsUi.careers.poweredBy")}
      </footer>
    </div>
  );
}

export function CareersNotFound({ orgSlug }: { orgSlug?: string }) {
  const { t } = useT();
  return (
    <CareersShell>
      <div className="mx-auto max-w-md space-y-4 py-16 text-center">
        <SearchX className="mx-auto h-10 w-10 text-muted-foreground" aria-hidden="true" />
        <h1 className="text-2xl font-semibold">{t("atsUi.careers.notFoundTitle")}</h1>
        <p className="text-muted-foreground">{t("atsUi.careers.notFoundBody")}</p>
        {orgSlug && (
          <Button asChild variant="outline">
            <Link to="/careers/$orgSlug" params={{ orgSlug }}>
              {t("atsUi.careers.toPortal")}
            </Link>
          </Button>
        )}
      </div>
    </CareersShell>
  );
}

export function PostingDescription({ text }: { text: string | null }) {
  return (
    <div className="space-y-4 leading-relaxed wrap-anywhere">
      {parsePostingDescription(text).map((block, index) =>
        block.type === "heading" ? (
          <h2 key={index} className="pt-2 text-lg font-semibold">
            {block.text}
          </h2>
        ) : block.type === "list" ? (
          <ul key={index} className="list-disc space-y-1 pl-5">
            {block.items.map((item, at) => (
              <li key={at}>{item}</li>
            ))}
          </ul>
        ) : (
          <p key={index} className="whitespace-pre-line">
            {block.text}
          </p>
        ),
      )}
    </div>
  );
}

/** Employment type and seniority as text chips (never icons alone). */
/**
 * Desktop side card of a posting (sección 3): area, location, work mode, employment type and
 * seniority. Response time joins it with P1.7. Hidden on mobile, where the facts line and the
 * chips under the title say the same.
 */
export function PostingSideCard({ job }: { job: PostingFactsSource }) {
  const { t } = useT();
  const rows = [
    ["department", job.department],
    ["location", job.location],
    ["workMode", job.work_mode && t(`atsUi.facts.workMode.${job.work_mode}`)],
    [
      "employmentType",
      job.employment_type && t(`atsUi.facts.employmentType.${job.employment_type}`),
    ],
    ["seniority", job.seniority && t(`atsUi.facts.seniority.${job.seniority}`)],
  ].filter((row): row is [string, string] => Boolean(row[1]));
  if (!rows.length) return null;
  return (
    <aside
      aria-labelledby="posting-side-title"
      className="hidden rounded-2xl border bg-card p-6 lg:sticky lg:top-8 lg:block"
    >
      <h2 id="posting-side-title" className="text-sm font-bold uppercase tracking-wider">
        {t("atsUi.careers.sideTitle")}
      </h2>
      <dl className="mt-4 space-y-4">
        {rows.map(([key, value]) => (
          <div key={key} className="space-y-1">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t(`atsUi.careers.side.${key}`)}
            </dt>
            <dd className="text-sm font-medium wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}

export function PostingChips({ job }: { job: PostingFactsSource }) {
  const { t } = useT();
  const chips = [
    job.employment_type && t(`atsUi.facts.employmentType.${job.employment_type}`),
    job.seniority && t(`atsUi.facts.seniority.${job.seniority}`),
  ].filter((chip): chip is string => Boolean(chip));
  if (!chips.length) return null;
  return (
    <ul aria-label={t("atsUi.careers.factsLabel")} className="flex flex-wrap gap-1.5">
      {chips.map((chip) => (
        <li
          key={chip}
          className="rounded-full border bg-muted/50 px-2.5 py-0.5 text-xs font-medium text-foreground"
        >
          {chip}
        </li>
      ))}
    </ul>
  );
}
