import { humaHead } from "@/lib/page-head";
import { ApplicationInterviews } from "@/components/recruiting/application/application-interviews";
import { ApplicationCv } from "@/components/recruiting/application/application-cv";
import { ApplicationIntake } from "@/components/recruiting/application/application-intake";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import {
  ApplicationActions,
  ApplicationActivity,
  applicationLabels,
  candidateName,
  type ApplicationRow,
  type Transition,
} from "@/components/recruiting/application/application-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { translate, useT } from "@/lib/i18n";
import { useModuleAccess } from "@/lib/people/hooks";
import { peopleErrorCode } from "@/lib/people/types";
import { getRecruitingApplicationFn } from "@/lib/recruiting-applications.functions";
import {
  recruitingApplicationKeys,
  rejectionReasonsQuery,
  useTransitionRecruitingApplication,
} from "@/lib/recruiting/application-queries";
import { recruitingApplicationInputSchema } from "@/lib/recruiting/application-schemas";
import { recruitingJobQuery } from "@/lib/recruiting/job-queries";

export const Route = createFileRoute(
  "/dashboard/recruiting/jobs/$jobId/applications/$applicationId",
)({
  head: () => humaHead(translate("ats.titles.application"), translate("ats.titles.description")),
  validateSearch: (raw: Record<string, unknown>) => ({
    stageId: typeof raw.stageId === "string" ? raw.stageId : undefined,
    status:
      raw.status === "active" || raw.status === "rejected" || raw.status === "hired"
        ? raw.status
        : undefined,
    view: raw.view === "board" ? ("board" as const) : undefined,
  }),
  component: ApplicationPage,
});

function ApplicationPage() {
  const { jobId, applicationId } = Route.useParams();
  const { session } = Route.useRouteContext();
  return (
    <ApplicationDetail
      key={`${session.user.id}:${session.activeOrganizationId}:${jobId}:${applicationId}`}
    />
  );
}

function ApplicationDetail() {
  const { jobId, applicationId } = Route.useParams();
  const { session } = Route.useRouteContext();
  const search = Route.useSearch();
  const { lang, t } = useT();
  const labels = applicationLabels(lang);
  const modules = useModuleAccess();
  const access = modules.recruiting;
  const orgId = session.activeOrganizationId ?? "";
  const canRead =
    recruitingApplicationInputSchema.safeParse({ orgId, jobId, applicationId }).success &&
    (access === "view" || access === "edit");
  const job = useQuery({
    ...recruitingJobQuery(orgId, jobId),
    enabled: canRead,
    retry: false,
    gcTime: 0,
  });
  const reasons = useQuery({ ...rejectionReasonsQuery(orgId), enabled: canRead, retry: false });
  const detail = useQuery({
    queryKey: [...recruitingApplicationKeys.detail(orgId, jobId, applicationId), session.user.id],
    queryFn: () => getRecruitingApplicationFn({ data: { orgId, jobId, applicationId } }),
    enabled: canRead,
    retry: false,
    gcTime: 0,
  });
  const operation = useTransitionRecruitingApplication();
  const [feedback, setFeedback] = useState<{
    message: string;
    error: boolean;
  }>();
  const busy = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const row = detail.data;
  const vacancy = job.data;
  const editable = Boolean(
    vacancy &&
    (vacancy.status === "open" || vacancy.status === "paused") &&
    access === "edit" &&
    vacancy.myAccess === "edit",
  );
  const restricted = [job.error, detail.error].some(
    (error) => error && ["forbidden", "not_found"].includes(peopleErrorCode(error)),
  );

  async function move(application: ApplicationRow, command: Transition) {
    if (!editable || busy.current) return;
    busy.current = true;
    setFeedback(undefined);
    try {
      const result = await operation.mutateAsync({
        ...command,
        orgId,
        jobId,
        applicationId: application.id,
        expectedVersion: application.version,
      });
      setFeedback({
        message: result.kind === "ok" ? labels.moved : labels.conflict,
        error: result.kind !== "ok",
      });
      await detail.refetch();
    } catch (error) {
      const code = peopleErrorCode(error);
      setFeedback({
        message:
          code === "invalid"
            ? labels.invalid
            : code === "forbidden" || code === "not_found"
              ? labels.unavailable
              : labels.failed,
        error: true,
      });
      if (code === "forbidden" || code === "not_found") {
        await job.refetch();
        await detail.refetch();
      }
    } finally {
      busy.current = false;
      heading.current?.focus();
    }
  }

  const back = (
    <Link
      to="/dashboard/recruiting/jobs/$jobId/applications"
      params={{ jobId }}
      search={search}
      className="text-sm text-primary hover:underline"
    >
      {labels.applications}
    </Link>
  );
  if (!canRead || restricted)
    return (
      <div className="space-y-3 rounded-lg border p-5">
        <p role="alert">{labels.unavailable}</p>
        {job.isSuccess && !job.isError ? (
          back
        ) : (
          <Link
            to="/dashboard/recruiting/jobs"
            search={{ status: undefined }}
            className="text-sm text-primary hover:underline"
          >
            {labels.jobs}
          </Link>
        )}
      </div>
    );
  if (job.isError || detail.isError)
    return (
      <div className="space-y-3 rounded-lg border p-5">
        <p role="alert">{labels.loadError}</p>
        <Button
          variant="outline"
          onClick={() => {
            void job.refetch();
            void detail.refetch();
          }}
        >
          {labels.retry}
        </Button>
      </div>
    );
  if (!vacancy || !row)
    return (
      <div role="status" aria-label={labels.loading}>
        <Skeleton className="h-56 w-full" />
      </div>
    );

  const stage = vacancy.stages.find((item) => item.id === row.stageId)?.name ?? labels.unknownStage;
  const update = new Intl.DateTimeFormat(lang, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(row.updatedAt));
  return (
    <section
      className="mx-auto max-w-4xl space-y-5"
      aria-labelledby="recruiting-application-heading"
    >
      {back}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">{vacancy.title}</p>
          <h1
            id="recruiting-application-heading"
            ref={heading}
            tabIndex={-1}
            className="text-2xl font-semibold tracking-tight"
          >
            {candidateName(row)}
          </h1>
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline">{stage}</Badge>
            <Badge variant="secondary">{labels.statuses[row.status]}</Badge>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {editable &&
            row.status === "active" &&
            (modules.records === "edit" || modules.payroll === "edit") && (
              <Button asChild>
                <Link
                  to="/dashboard/recruiting/jobs/$jobId/applications/$applicationId/hire"
                  params={{ jobId, applicationId }}
                >
                  {t("ats.hire.title")}
                </Link>
              </Button>
            )}
          {editable && (
            <ApplicationActions
              row={row}
              stages={vacancy.stages}
              labels={labels}
              pending={operation.isPending}
              reasons={reasons.data}
              onTransition={(application, command) => void move(application, command)}
            />
          )}
        </div>
      </header>
      {feedback && (
        <p
          role={feedback.error ? "alert" : "status"}
          className={feedback.error ? "text-sm text-destructive" : "text-sm"}
        >
          {feedback.message}
        </p>
      )}
      <Tabs defaultValue="summary">
        <TabsList>
          <TabsTrigger value="summary">{labels.summary}</TabsTrigger>
          <TabsTrigger value="activity">{labels.activity}</TabsTrigger>
          <TabsTrigger value="interviews">{t("ats.interviews.interviews")}</TabsTrigger>
        </TabsList>
        <TabsContent value="summary" className="rounded-lg border p-5">
          <ApplicationCv
            orgId={orgId}
            jobId={jobId}
            applicationId={applicationId}
            userId={session.user.id}
            canEdit={editable}
          />
          <ApplicationIntake
            orgId={orgId}
            jobId={jobId}
            applicationId={applicationId}
            userId={session.user.id}
          />
          <dl className="grid gap-4 text-sm sm:grid-cols-3">
            <div className="min-w-0">
              <dt className="text-muted-foreground">{labels.email}</dt>
              <dd className="wrap-anywhere font-medium">{row.candidate.email || labels.noValue}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{labels.source}</dt>
              <dd className="font-medium">{row.source || labels.noValue}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{labels.updated}</dt>
              <dd className="font-medium">
                <time dateTime={row.updatedAt}>{update}</time>
              </dd>
            </div>
          </dl>
        </TabsContent>
        <TabsContent value="activity" className="rounded-lg border p-5">
          <ApplicationActivity
            history={row.history}
            stages={vacancy.stages}
            labels={labels}
            locale={lang}
            reasons={reasons.data}
          />
        </TabsContent>
        <TabsContent value="interviews" className="rounded-lg border p-5">
          <ApplicationInterviews
            orgId={orgId}
            jobId={jobId}
            applicationId={applicationId}
            userId={session.user.id}
            canEdit={editable}
            interviewerOptions={vacancy.team.map(({ userId, displayName }) => ({
              userId,
              label: displayName,
            }))}
          />
        </TabsContent>
      </Tabs>
    </section>
  );
}
