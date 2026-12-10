import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ExternalLink, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import type { CareersSource } from "@/lib/recruiting/careers-seo";
import { parsePostingDescription } from "@/lib/recruiting/posting-format";
import type { PostingFactsSource } from "@/lib/recruiting/posting-facts";
import {
  accentStyle,
  responseTimeParts,
  type PortalBranding,
} from "@/lib/recruiting/portal-branding";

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

/** Public careers frame: company line on top, help and "Con tecnología de HUMA" at the bottom. */
export function CareersShell({
  company,
  logoUrl,
  orgSlug,
  source,
  wide = false,
  branding,
  help = false,
  cover,
  children,
}: {
  company?: string;
  logoUrl?: string | null;
  /** Makes the company line a link to its portal. */
  orgSlug?: string;
  /** Origin (?source=) kept on the link back to the portal (P0.7). */
  source?: CareersSource;
  /** Room for a side column on desktop (posting side card, portal "Sobre"). */
  wide?: boolean;
  /** P1.3 accent (already checked for AA) and P1.9 contact. */
  branding?: PortalBranding;
  /** Shows the candidate help in the footer (P1.9). */
  help?: boolean;
  /** P1.3 cover band under the header (decorative: no text goes over it). */
  cover?: string | null;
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
    <div
      className={`flex min-h-dvh flex-col bg-background ${branding?.accent ? "careers-accent" : ""}`}
      style={accentStyle(branding?.accent ?? null)}
    >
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
      {cover && <CoverBand src={cover} />}
      <main className={`mx-auto w-full ${width} flex-1 px-5 py-10 sm:px-8 sm:py-12`}>
        {children}
      </main>
      <footer className="border-t">
        {help && company && (
          <CandidateHelp
            company={company}
            contactEmail={branding?.contactEmail ?? null}
            width={width}
          />
        )}
        <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 py-6 text-center text-xs text-muted-foreground">
          <span>{t("atsUi.careers.poweredBy")}</span>
          <span aria-hidden="true">·</span>
          <a href="/privacy" className="underline-offset-4 hover:text-foreground hover:underline">
            {t("careersPortal.help.privacy")}
          </a>
        </p>
      </footer>
    </div>
  );
}

/** Cover image: at most 140 px tall on phones and 240 px on desktop, cropped to the width. */
function CoverBand({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <div className="h-[140px] w-full overflow-hidden bg-muted sm:h-[240px]">
      <img
        src={src}
        alt=""
        className="h-full w-full object-cover"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

/**
 * A translated sentence with an "{email}" slot, filled with a mailto link (the address is the
 * company's reply-to, never typed by the visitor).
 */
export function MailText({ text, email }: { text: string; email: string }) {
  const [before, ...rest] = text.split("{email}");
  return (
    <>
      {before}
      {rest.length > 0 && (
        <a
          href={`mailto:${email}`}
          className="font-medium text-foreground underline underline-offset-4 wrap-anywhere"
        >
          {email}
        </a>
      )}
      {rest.join("{email}")}
    </>
  );
}

/**
 * Short candidate help (P1.9): how to apply, what happens next, how to ask for your data and the
 * company contact (its reply-to address). The platform sentence is a draft for legal review (B10).
 */
export function CandidateHelp({
  company,
  contactEmail,
  width = "max-w-3xl",
}: {
  company: string;
  contactEmail: string | null;
  width?: string;
}) {
  const { t } = useT();
  const items = [
    ["howTitle", t("careersPortal.help.howBody")],
    ["afterTitle", t("careersPortal.help.afterBody", { company })],
    [
      "dataTitle",
      contactEmail ? (
        <MailText text={t("careersPortal.help.dataBodyEmail", { company })} email={contactEmail} />
      ) : (
        t("careersPortal.help.dataBody", { company })
      ),
    ],
  ] as const;
  return (
    <section
      aria-labelledby="careers-help-title"
      className={`mx-auto w-full ${width} border-b px-5 py-8 sm:px-8`}
    >
      <h2 id="careers-help-title" className="text-sm font-bold uppercase tracking-wider">
        {t("careersPortal.help.title")}
      </h2>
      <dl className="mt-4 grid gap-5 text-sm sm:grid-cols-3">
        {items.map(([key, body]) => (
          <div key={key} className="space-y-1">
            <dt className="font-semibold">{t(`careersPortal.help.${key}`)}</dt>
            <dd className="leading-relaxed text-muted-foreground">{body}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
        {t("careersPortal.help.platform", { company })}
      </p>
    </section>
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

/**
 * Desktop side card of a posting (sección 3): area, location, work mode, employment type and
 * seniority. Response time joins it with P1.7. Hidden on mobile, where the facts line and the
 * chips under the title say the same and the "Sobre {empresa}" block says the response time.
 */
export function PostingSideCard({
  job,
  responseDays = null,
}: {
  job: PostingFactsSource;
  /** P1.7 typical response time of the company. */
  responseDays?: number | null;
}) {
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
    ["responseTime", responseDays ? responseTimeText(responseDays, t) : null],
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
              {key === "responseTime"
                ? t("careersPortal.about.responseTime")
                : t(`atsUi.careers.side.${key}`)}
            </dt>
            <dd className="text-sm font-medium wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}

/** "Solemos responder en unas 2 semanas" (P1.7). */
export function responseTimeText(
  days: number,
  t: (key: string, vars?: Record<string, string | number>) => string,
): string {
  const { unit, count } = responseTimeParts(days);
  return t(`careersPortal.responseTime.${unit}`, { count });
}

/** External link of the company (https, checked on save and on read); opens in a new tab. */
export function CompanyLink({ href, label }: { href: string; label: string }) {
  const { t } = useT();
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium underline underline-offset-4 hover:text-primary"
    >
      {label}
      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
      <span className="sr-only">{t("careersPortal.about.newTab")}</span>
    </a>
  );
}

/**
 * "Sobre {empresa}" of the portal (P1.3): the company's own text, its links and the typical
 * response time. A side column on desktop and a tab on phones; nothing when there is nothing.
 */
export function CompanyAbout({
  company,
  branding,
  headingId,
}: {
  company: string;
  branding: PortalBranding;
  headingId: string;
}) {
  const { t } = useT();
  const { about, websiteUrl, linkedinUrl, responseDays } = branding;
  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <h2 id={headingId} className="text-lg font-semibold wrap-anywhere">
        {t("careersPortal.about.title", { company })}
      </h2>
      {about && (
        <p className="text-sm leading-relaxed whitespace-pre-line wrap-anywhere">{about}</p>
      )}
      {responseDays && (
        <p className="text-sm text-muted-foreground">{responseTimeText(responseDays, t)}</p>
      )}
      {(websiteUrl || linkedinUrl) && (
        <ul className="flex flex-wrap gap-x-5">
          {websiteUrl && (
            <li>
              <CompanyLink href={websiteUrl} label={t("careersPortal.about.website")} />
            </li>
          )}
          {linkedinUrl && (
            <li>
              <CompanyLink href={linkedinUrl} label={t("careersPortal.about.linkedin")} />
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

export function hasCompanyAbout(branding: PortalBranding): boolean {
  return Boolean(
    branding.about || branding.websiteUrl || branding.linkedinUrl || branding.responseDays,
  );
}

/** Employment type and seniority as text chips (never icons alone). */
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
