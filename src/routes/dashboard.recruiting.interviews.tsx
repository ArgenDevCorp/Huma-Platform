import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { humaHead } from "@/lib/page-head";
import { translate, useT } from "@/lib/i18n";
import { useModuleAccess } from "@/lib/people/hooks";
import { listMyInterviewsFn } from "@/lib/recruiting-my-interviews.functions";

export const Route = createFileRoute("/dashboard/recruiting/interviews")({
  head: () =>
    humaHead(translate("ats.myInterviews.title"), translate("ats.myInterviews.description")),
  component: MyInterviews,
});

function MyInterviews() {
  const { session } = Route.useRouteContext();
  const { t, lang } = useT();
  const access = useModuleAccess().recruiting;
  const orgId = session.activeOrganizationId ?? "";
  const canRead = Boolean(orgId) && (access === "view" || access === "edit");
  const query = useQuery({
    queryKey: ["recruiting-my-interviews", orgId, session.user.id],
    queryFn: () => listMyInterviewsFn({ data: { orgId } }),
    enabled: canRead,
    retry: false,
    gcTime: 0,
  });
  const when = (iso: string, timeZone: string) => {
    try {
      return new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
        dateStyle: "full",
        timeStyle: "short",
        timeZone,
      }).format(new Date(iso));
    } catch {
      return new Date(iso).toLocaleString();
    }
  };

  return (
    <section aria-labelledby="my-interviews-title" className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 id="my-interviews-title" className="text-2xl font-semibold tracking-tight">
            {t("ats.myInterviews.title")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("ats.myInterviews.description")}</p>
        </div>
        <Button asChild variant="outline">
          <Link to="/dashboard/recruiting/jobs" search={{ status: undefined }}>
            {t("ats.myInterviews.backToJobs")}
          </Link>
        </Button>
      </header>
      {!canRead && <p role="alert">{t("ats.common.unavailable")}</p>}
      {canRead && query.isPending && <p role="status">{t("ats.common.loading")}</p>}
      {canRead && query.isError && (
        <div role="alert" className="space-y-2">
          <p>{t("ats.myInterviews.error")}</p>
          <Button type="button" variant="outline" onClick={() => void query.refetch()}>
            {t("ats.common.retry")}
          </Button>
        </div>
      )}
      {query.data?.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("ats.myInterviews.empty")}</p>
      )}
      {query.data && query.data.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {query.data.map((interview) => (
            <li key={interview.interviewId} className="flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-medium wrap-anywhere">{interview.candidateName}</p>
                <p className="text-sm text-muted-foreground wrap-anywhere">{interview.jobTitle}</p>
                <p className="text-sm">
                  <time dateTime={interview.startsAt}>
                    {when(interview.startsAt, interview.timezone)}
                  </time>{" "}
                  · {t("ats.myInterviews.minutes", { minutes: String(interview.durationMinutes) })}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {interview.cancelledAt ? (
                  <Badge variant="outline">{t("ats.interviews.cancelled")}</Badge>
                ) : interview.evaluated ? (
                  <Badge variant="outline">{t("ats.myInterviews.evaluated")}</Badge>
                ) : null}
                {interview.canOpen ? (
                  <Button asChild size="sm" variant="outline">
                    <Link
                      to="/dashboard/recruiting/jobs/$jobId/applications/$applicationId"
                      params={{ jobId: interview.jobId, applicationId: interview.applicationId }}
                      search={{ stageId: undefined, status: undefined, view: undefined }}
                    >
                      {t("ats.myInterviews.open")}
                    </Link>
                  </Button>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    {t("ats.myInterviews.noAccess")}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
