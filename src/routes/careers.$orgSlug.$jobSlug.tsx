import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  CareersNotFound,
  CareersShell,
  PostingDescription,
} from "@/components/recruiting/careers/careers-layout";
import { applyLabels } from "@/components/recruiting/careers/apply/apply-model";
import { useT } from "@/lib/i18n";
import { getCareerPostings } from "@/lib/recruiting-careers.functions";
import { getPublicApplyDefinitionFn } from "@/lib/recruiting-public-apply.functions";
import { readApplyDefinition } from "@/lib/recruiting/public-apply-view";
import { translate } from "@/lib/i18n";
import { closingDay } from "@/lib/recruiting/posting-dates";

export const Route = createFileRoute("/careers/$orgSlug/$jobSlug")({
  loader: async ({ params }) => {
    const [job] = await getCareerPostings({ data: params });
    if (!job) throw notFound();
    let acceptsApplications = false;
    try {
      acceptsApplications = Boolean(
        readApplyDefinition(await getPublicApplyDefinitionFn({ data: params })),
      );
    } catch {
      // A posting remains readable when the apply definition is temporarily unavailable.
    }
    return { ...job, acceptsApplications };
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData
          ? `${loaderData.title} · ${loaderData.org_name}`
          : translate("ats.careers.portal"),
      },
    ],
  }),
  component: CareerPosting,
  notFoundComponent: PostingNotFound,
});

function CareerPosting() {
  const job = Route.useLoaderData();
  const params = Route.useParams();
  const { t, lang } = useT();
  const labels = applyLabels(lang);
  return (
    <CareersShell company={job.org_name}>
      <Link
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        to="/careers/$orgSlug"
        params={{ orgSlug: params.orgSlug }}
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {labels.portal}
      </Link>
      <h1 className="mt-6 text-3xl font-semibold wrap-anywhere sm:text-4xl">{job.title}</h1>
      {(job.location || job.closes_at) && (
        <p className="mt-2 text-sm text-muted-foreground">
          {[
            job.location && t("atsUi.careers.location", { location: job.location }),
            job.closes_at &&
              t("atsUi.careers.closesOn", {
                date: closingDay(job.closes_at, lang, job.org_timezone),
              }),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      {job.acceptsApplications ? (
        <Button asChild className="mt-5 hidden min-h-11 sm:inline-flex">
          <Link to="/careers/$orgSlug/$jobSlug/apply" params={params}>
            {labels.apply}
          </Link>
        </Button>
      ) : (
        <p role="status" className="mt-5 rounded-lg bg-muted p-3 text-sm text-muted-foreground">
          {t("atsUi.careers.noApply")}
        </p>
      )}
      <div className="mt-8 pb-24 sm:pb-0">
        <PostingDescription text={job.description} />
      </div>
      {job.acceptsApplications && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-card/95 p-4 backdrop-blur sm:hidden">
          <Button asChild className="min-h-11 w-full">
            <Link to="/careers/$orgSlug/$jobSlug/apply" params={params}>
              {labels.apply}
            </Link>
          </Button>
        </div>
      )}
    </CareersShell>
  );
}

function PostingNotFound() {
  const { orgSlug } = Route.useParams();
  return <CareersNotFound orgSlug={orgSlug} />;
}
