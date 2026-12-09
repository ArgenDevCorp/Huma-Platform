import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { applyLabels } from "@/components/recruiting/careers/apply/apply-model";
import { useT } from "@/lib/i18n";
import { getCareerPostings } from "@/lib/recruiting-careers.functions";
import { getPublicApplyDefinitionFn } from "@/lib/recruiting-public-apply.functions";
import { readApplyDefinition } from "@/lib/recruiting/public-apply-view";
import { translate } from "@/lib/i18n";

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
});

function CareerPosting() {
  const job = Route.useLoaderData();
  const params = Route.useParams();
  const labels = applyLabels(useT().lang);
  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-12 sm:px-8">
      <Link
        className="inline-block text-sm underline"
        to="/careers/$orgSlug"
        params={{ orgSlug: params.orgSlug }}
      >
        {labels.portal}
      </Link>
      <p className="mt-8 text-sm text-muted-foreground">{job.org_name}</p>
      <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">{job.title}</h1>
      {job.acceptsApplications && (
        <Button asChild className="mt-5 min-h-11 w-full sm:w-auto">
          <Link to="/careers/$orgSlug/$jobSlug/apply" params={params}>
            {labels.apply}
          </Link>
        </Button>
      )}
      <div className="mt-8 whitespace-pre-wrap wrap-anywhere leading-relaxed">
        {job.description}
      </div>
    </main>
  );
}
