import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { getCareerPostings } from "@/lib/recruiting-careers.functions";

export const Route = createFileRoute("/careers/$orgSlug/$jobSlug")({
  loader: async ({ params }) => {
    const [job] = await getCareerPostings({ data: params });
    if (!job) throw notFound();
    return job;
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${loaderData.title} · ${loaderData.org_name}` : "Vacante" }],
  }),
  component: CareerPosting,
});

function CareerPosting() {
  const job = Route.useLoaderData();
  const { orgSlug } = Route.useParams();
  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-12 sm:px-8">
      <Link className="inline-block text-sm underline" to="/careers/$orgSlug" params={{ orgSlug }}>
        Volver a las vacantes
      </Link>
      <p className="mt-8 text-sm text-muted-foreground">{job.org_name}</p>
      <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">{job.title}</h1>
      <div className="mt-8 whitespace-pre-wrap wrap-anywhere leading-relaxed">
        {job.description}
      </div>
    </main>
  );
}
