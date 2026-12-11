import { useEffect, useRef, useState } from "react";
import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  CareersNotFound,
  CareersShell,
  CompanyLink,
  CompanyMark,
  PostingChips,
  PostingDescription,
  PostingSideCard,
  responseTimeText,
} from "@/components/recruiting/careers/careers-layout";
import { factsLine, salaryText } from "@/lib/recruiting/posting-facts";
import { PostingShare } from "@/components/recruiting/careers/posting-share";
import { applyLabels } from "@/components/recruiting/careers/apply/apply-model";
import { translate, useT } from "@/lib/i18n";
import { getCareerPostings } from "@/lib/recruiting-careers.functions";
import { getPublicApplyDefinitionFn } from "@/lib/recruiting-public-apply.functions";
import { publicApplyState } from "@/lib/recruiting/public-apply-view";
import { closingDay } from "@/lib/recruiting/posting-dates";
import {
  CAREERS_FALLBACK_IMAGE,
  careersHead,
  careersSearch,
  careersUrl,
  daysSincePosted,
  jobPostingJsonLd,
  plainExcerpt,
  relativeDays,
  serializeJsonLd,
} from "@/lib/recruiting/careers-seo";

export const Route = createFileRoute("/careers/$orgSlug/$jobSlug")({
  validateSearch: careersSearch,
  loader: async ({ params }) => {
    const page = await getCareerPostings({ data: params });
    const job = page?.jobs[0];
    if (!page || !job) throw notFound();
    let applyState: "open" | "paused" | "closed" = "closed";
    try {
      applyState = publicApplyState(await getPublicApplyDefinitionFn({ data: params }));
    } catch {
      // A posting remains readable when the apply definition is temporarily unavailable.
    }
    const url = careersUrl(page.origin, `/careers/${params.orgSlug}/${params.jobSlug}`);
    return {
      job,
      acceptsApplications: applyState === "open",
      // A paused portal (unusual volume) says so instead of "no recibe postulaciones".
      applyPaused: applyState === "paused",
      url,
      logoUrl: page.logoUrl,
      branding: page.branding,
      image: page.logoUrl ?? careersUrl(page.origin, CAREERS_FALLBACK_IMAGE),
      now: page.now,
    };
  },
  head: ({ loaderData }) => {
    if (!loaderData) return { meta: [{ title: translate("ats.careers.portal") }] };
    const { job, url, image, logoUrl, branding, acceptsApplications } = loaderData;
    const head = careersHead({
      title: `${job.title} · ${job.org_name}`,
      description:
        plainExcerpt(job.description) ||
        translate("atsUi.careers.portalDescription", { company: job.org_name }),
      url,
      image,
      type: "article",
    });
    const jsonLd = jobPostingJsonLd({
      title: job.title,
      description: job.description,
      requirements: job.requirements,
      benefits: job.benefits,
      sectionTitles: {
        requirements: translate("atsUi.careers.requirements"),
        benefits: translate("atsUi.careers.benefits"),
      },
      workMode: job.work_mode,
      employmentType: job.employment_type,
      salary: job.salary,
      publishedAt: job.published_at,
      closesAt: job.closes_at,
      company: job.org_name,
      logoUrl,
      websiteUrl: branding.websiteUrl,
      city: job.city,
      country: job.country,
      url,
      jobSlug: job.job_slug,
      directApply: acceptsApplications,
    });
    return {
      ...head,
      scripts: jsonLd ? [{ type: "application/ld+json", children: serializeJsonLd(jsonLd) }] : [],
    };
  },
  component: CareerPosting,
  notFoundComponent: PostingNotFound,
});

/**
 * Shows the desktop sticky CTA once the top button has scrolled out of view, and hides it again
 * when the bottom CTA (next to the footer) is visible, so it never covers the footer (P0.8).
 */
function useStickyCta() {
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || !top.current || !bottom.current) return;
    let topGone = false;
    let bottomShown = false;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === top.current)
          topGone = !entry.isIntersecting && entry.boundingClientRect.top < 0;
        else bottomShown = entry.isIntersecting;
      }
      setVisible(topGone && !bottomShown);
    });
    observer.observe(top.current);
    observer.observe(bottom.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    // Focused fields are not hidden behind the bar.
    document.documentElement.style.scrollPaddingBottom = visible ? "6rem" : "";
    return () => {
      document.documentElement.style.scrollPaddingBottom = "";
    };
  }, [visible]);
  return { top, bottom, visible };
}

function CareerPosting() {
  const { job, acceptsApplications, applyPaused, url, logoUrl, branding, now } =
    Route.useLoaderData();
  const params = Route.useParams();
  const search = Route.useSearch();
  const { t, lang } = useT();
  const labels = applyLabels(lang);
  const sticky = useStickyCta();
  const days = daysSincePosted(job.published_at, now, job.org_timezone);
  const facts = factsLine(job, t);
  const applyLink = (className: string) => (
    <Button asChild className={className}>
      <Link to="/careers/$orgSlug/$jobSlug/apply" params={params} search={search}>
        {labels.apply}
      </Link>
    </Button>
  );
  return (
    <CareersShell
      company={job.org_name}
      logoUrl={logoUrl}
      orgSlug={params.orgSlug}
      source={search.source}
      branding={branding}
      help
      wide
    >
      <nav aria-label={t("atsUi.careers.breadcrumb")}>
        <ol className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
          <li className="shrink-0">
            <Link
              className="underline-offset-4 hover:text-foreground hover:underline"
              to="/careers/$orgSlug"
              params={{ orgSlug: params.orgSlug }}
              search={search}
            >
              {t("atsUi.careers.jobs")}
            </Link>
          </li>
          <li aria-hidden="true" className="shrink-0">
            <ChevronRight className="h-3.5 w-3.5" />
          </li>
          <li aria-current="page" className="min-w-0 truncate">
            {job.title}
          </li>
        </ol>
      </nav>
      <div className="lg:mt-6 lg:grid lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start lg:gap-12">
        <div className="min-w-0">
          <h1 className="mt-6 lg:mt-0 text-3xl font-semibold wrap-anywhere sm:text-4xl">
            {job.title}
          </h1>
          {facts && <p className="mt-3 font-medium">{facts}</p>}
          <div className="mt-3 empty:hidden">
            <PostingChips job={job} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {[
              t("atsUi.careers.publishedAgo", { when: relativeDays(days, lang) }),
              job.closes_at &&
                t("atsUi.careers.closesOn", {
                  date: closingDay(job.closes_at, lang, job.org_timezone),
                }),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <div ref={sticky.top} className="mt-5">
            {acceptsApplications ? (
              applyLink("hidden min-h-11 sm:inline-flex")
            ) : (
              <p role="status" className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">
                {applyPaused ? t("atsUi.careers.applyPaused") : t("atsUi.careers.noApply")}
              </p>
            )}
          </div>
          <div className="mt-4">
            <PostingShare url={url} jobTitle={job.title} company={job.org_name} />
          </div>
          <div className="mt-6 space-y-10 border-t pt-8">
            <PostingDescription text={job.description} />
            {(["requirements", "benefits"] as const).map(
              (section) =>
                job[section] && (
                  <section
                    key={section}
                    aria-labelledby={`posting-${section}-title`}
                    className="space-y-3"
                  >
                    <h2 id={`posting-${section}-title`} className="text-xl font-semibold">
                      {t(`atsUi.careers.${section}`)}
                    </h2>
                    <PostingDescription text={job[section]} />
                  </section>
                ),
            )}
            {job.salary && (
              <section aria-labelledby="posting-salary-title" className="space-y-2">
                <h2 id="posting-salary-title" className="text-xl font-semibold">
                  {t("atsUi.careers.salary")}
                </h2>
                <p className="text-lg font-medium">{salaryText(job.salary, lang, t)}</p>
              </section>
            )}
          </div>
          <div ref={sticky.bottom} className="mt-10 space-y-4 pb-24 sm:pb-0">
            {acceptsApplications && (
              <section
                aria-labelledby="posting-cta-title"
                className="flex flex-col gap-4 rounded-2xl border bg-card p-6 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <h2 id="posting-cta-title" className="text-lg font-semibold">
                    {t("atsUi.careers.ctaTitle")}
                  </h2>
                  <p className="text-sm text-muted-foreground">{t("atsUi.careers.ctaBody")}</p>
                </div>
                {applyLink("min-h-11 w-full sm:w-auto")}
              </section>
            )}
            <section
              aria-labelledby="posting-about-title"
              className="flex items-center gap-4 rounded-2xl border bg-card p-6"
            >
              <CompanyMark company={job.org_name} logoUrl={logoUrl} size="lg" />
              <div className="min-w-0 space-y-1">
                <h2 id="posting-about-title" className="text-lg font-semibold wrap-anywhere">
                  {t("atsUi.careers.aboutTitle", { company: job.org_name })}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {t("atsUi.careers.aboutBody", { company: job.org_name })}
                </p>
                {branding.responseDays && (
                  // The side card says it from lg; below, this is the only place (P1.7).
                  <p className="text-sm text-muted-foreground lg:hidden">
                    {responseTimeText(branding.responseDays, t)}
                  </p>
                )}
                <div className="flex flex-wrap gap-x-5">
                  <Link
                    to="/careers/$orgSlug"
                    params={{ orgSlug: params.orgSlug }}
                    search={search}
                    className="inline-flex min-h-11 items-center gap-1 text-sm font-medium underline underline-offset-4"
                  >
                    {t("atsUi.careers.toPortal")}
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  {branding.websiteUrl && (
                    <CompanyLink
                      href={branding.websiteUrl}
                      label={t("careersPortal.about.website")}
                    />
                  )}
                </div>
              </div>
            </section>
          </div>
        </div>
        <PostingSideCard job={job} responseDays={branding.responseDays} />
      </div>
      {acceptsApplications && (
        <>
          <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-card/95 p-4 backdrop-blur sm:hidden">
            {applyLink("min-h-11 w-full")}
          </div>
          <div
            hidden={!sticky.visible}
            inert={!sticky.visible}
            className="fixed inset-x-0 bottom-0 z-20 hidden border-t bg-card/95 backdrop-blur sm:block [@media(max-height:500px)]:!hidden"
          >
            <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 px-8 py-3 lg:max-w-5xl">
              <p className="min-w-0 truncate font-semibold">{job.title}</p>
              {applyLink("min-h-11 shrink-0")}
            </div>
          </div>
        </>
      )}
    </CareersShell>
  );
}

function PostingNotFound() {
  const { orgSlug } = Route.useParams();
  return <CareersNotFound orgSlug={orgSlug} />;
}
