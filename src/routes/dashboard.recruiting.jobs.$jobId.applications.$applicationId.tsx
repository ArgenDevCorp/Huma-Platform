import { humaHead } from "@/lib/page-head";
import {
  ApplicationInterviews,
  ApplicationNotes,
} from "@/components/recruiting/application/application-interviews";
import { ApplicationCv } from "@/components/recruiting/application/application-cv";
import {
  ApplicationIntake,
  ApplicationIntakeContact,
} from "@/components/recruiting/application/application-intake";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  ApplicationActions,
  ApplicationActivity,
  applicationLabels,
  candidateName,
  reasonLabel,
  sourceLabel,
  stageMoves,
  type ApplicationRow,
  type Transition,
} from "@/components/recruiting/application/application-ui";
import {
  ApplicationStatusBadge,
  BackLink,
  EmptyState,
  Field,
  InitialsAvatar,
  RecruitingPageHeader,
  RelativeTime,
  StageBadge,
  TabPanel,
  UnderlineTabs,
} from "@/components/recruiting/recruiting-ui";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { BadgeCheck, UserX, Users, XCircle } from "lucide-react";
import { toast } from "sonner";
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

const DETAIL_TABS = ["summary", "interviews", "notes", "activity"] as const;
type DetailTab = (typeof DETAIL_TABS)[number];

export const Route = createFileRoute(
  "/dashboard/recruiting/jobs/$jobId/applications/$applicationId",
)({
  head: () => humaHead(translate("ats.titles.application"), translate("ats.titles.description")),
  validateSearch: (
    raw: Record<string, unknown>,
  ): {
    stageId: string | undefined;
    status: string | undefined;
    view: "board" | undefined;
    /** Open tab (summary when absent), so a link or a reload keeps it. */
    tab?: DetailTab;
  } => ({
    stageId: typeof raw.stageId === "string" ? raw.stageId : undefined,
    status:
      raw.status === "active" || raw.status === "rejected" || raw.status === "hired"
        ? raw.status
        : undefined,
    view: raw.view === "board" ? ("board" as const) : undefined,
    ...(DETAIL_TABS.includes(raw.tab as DetailTab) && raw.tab !== "summary"
      ? { tab: raw.tab as DetailTab }
      : {}),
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
  const navigate = Route.useNavigate();
  const tab: DetailTab = search.tab ?? "summary";
  const setTab = (next: DetailTab) =>
    void navigate({
      search: (previous) => ({ ...previous, tab: next === "summary" ? undefined : next }),
      replace: true,
    });
  // Old links with "#interviews" (Mis entrevistas before ?tab=) still open that tab.
  useEffect(() => {
    if (window.location.hash === "#interviews" && !search.tab)
      void navigate({
        search: (previous) => ({ ...previous, tab: "interviews" }),
        hash: "",
        replace: true,
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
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
      if (result.kind === "ok") {
        const target =
          command.action === "move"
            ? vacancy?.stages.find((stage) => stage.id === command.toStageId)?.name
            : undefined;
        toast.success(
          command.action === "reject"
            ? t("atsUi.application.rejected")
            : command.action === "reopen"
              ? t("atsUi.application.reopened")
              : t("atsUi.application.moved", { stage: target ?? "" }),
        );
      } else setFeedback({ message: labels.conflict, error: true });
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

  const backToPipeline = (label: string) => (
    <BackLink
      to="/dashboard/recruiting/jobs/$jobId/applications"
      params={{ jobId }}
      search={search}
    >
      {label}
    </BackLink>
  );
  if (!canRead || restricted)
    return (
      <EmptyState
        role="alert"
        icon={Users}
        title={labels.unavailable}
        action={
          <Button asChild variant="outline">
            {job.isSuccess && !job.isError ? (
              <Link
                to="/dashboard/recruiting/jobs/$jobId/applications"
                params={{ jobId }}
                search={search}
              >
                {labels.applications}
              </Link>
            ) : (
              <Link to="/dashboard/recruiting/jobs" search={{ status: undefined }}>
                {labels.jobs}
              </Link>
            )}
          </Button>
        }
      />
    );
  if (job.isError || detail.isError)
    return (
      <EmptyState
        role="alert"
        icon={Users}
        title={labels.loadError}
        action={
          <Button
            variant="outline"
            onClick={() => {
              void job.refetch();
              void detail.refetch();
            }}
          >
            {labels.retry}
          </Button>
        }
      />
    );
  if (!vacancy || !row)
    return (
      <div role="status" aria-label={labels.loading}>
        <Skeleton className="h-56 w-full" />
      </div>
    );

  const stage = vacancy.stages.find((item) => item.id === row.stageId)?.name ?? labels.unknownStage;
  const name = candidateName(row);
  const { readyToHire } = stageMoves(row, vacancy.stages);
  const canHire =
    editable &&
    row.status === "active" &&
    readyToHire &&
    (modules.records === "edit" || modules.payroll === "edit");
  const created = row.history.find((event) => event.type === "application.created")?.occurredAt;
  const rejection =
    row.status === "rejected"
      ? [...row.history]
          .reverse()
          .find((event) => event.type === "application.stage_changed" && event.reasonCode)
      : undefined;
  const interviewerOptions = vacancy.team.map(({ userId, displayName }) => ({
    userId,
    label: displayName,
  }));
  const scope = { orgId, jobId, applicationId, userId: session.user.id };
  const tabs = [
    { id: "summary", label: t("atsUi.application.tabs.summary") },
    { id: "interviews", label: t("atsUi.application.tabs.interviews") },
    { id: "notes", label: t("atsUi.application.tabs.notes") },
    { id: "activity", label: t("atsUi.application.tabs.activity") },
  ] as const;

  return (
    <section className="space-y-6 pb-20 md:pb-0" aria-labelledby="recruiting-application-heading">
      <RecruitingPageHeader
        back={backToPipeline(t("atsUi.application.back", { job: vacancy.title }))}
        title={name}
        size="md"
        headingId="recruiting-application-heading"
        headingRef={heading}
        subtitle={
          <span className="flex items-center gap-2">
            <InitialsAvatar name={name} size="sm" />
            {[vacancy.title, row.source ? sourceLabel(labels, row.source) : undefined]
              .filter(Boolean)
              .join(" · ")}
          </span>
        }
        badges={
          row.status === "hired" ? (
            <ApplicationStatusBadge status="hired" label={labels.statuses.hired} />
          ) : (
            <StageBadge status={row.status} name={stage} />
          )
        }
        actions={
          editable && (
            <>
              {canHire && (
                <Button asChild>
                  <Link
                    to="/dashboard/recruiting/jobs/$jobId/applications/$applicationId/hire"
                    params={{ jobId, applicationId }}
                  >
                    <BadgeCheck aria-hidden="true" />
                    {t("atsUi.application.prepareHire")}
                  </Link>
                </Button>
              )}
              <ApplicationActions
                variant="buttons"
                row={row}
                stages={vacancy.stages}
                labels={labels}
                pending={operation.isPending}
                reasons={reasons.data}
                reasonsStatus={reasons.status}
                onRetryReasons={() => void reasons.refetch()}
                hidePrimary={canHire}
                onTransition={(application, command) => void move(application, command)}
              />
            </>
          )
        }
      />
      {feedback && (
        <p
          role={feedback.error ? "alert" : "status"}
          className={feedback.error ? "text-sm text-destructive" : "text-sm"}
        >
          {feedback.message}
        </p>
      )}
      {row.status === "rejected" && (
        <div
          role="status"
          className="flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold">{t("atsUi.application.rejectedAlert")}</p>
            {rejection?.type === "application.stage_changed" && rejection.reasonCode && (
              <p>
                {t("atsUi.application.rejectedReason", {
                  reason: reasonLabel(labels, rejection.reasonCode, reasons.data),
                })}
              </p>
            )}
            {rejection?.type === "application.stage_changed" && rejection.note && (
              <p className="whitespace-pre-wrap text-red-800/80">
                {labels.note}: {rejection.note}
              </p>
            )}
          </div>
        </div>
      )}
      {row.status === "hired" && (
        <div
          role="status"
          className="flex gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="font-semibold">{t("atsUi.application.hiredAlert")}</p>
        </div>
      )}
      <UnderlineTabs
        tabs={tabs}
        value={tab}
        onChange={setTab}
        label={name}
        idPrefix="application"
      />
      <TabPanel id="summary" idPrefix="application" active={tab === "summary"}>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            <ApplicationIntake {...scope} />
            <ApplicationCv {...scope} canEdit={editable && row.status === "active"} />
          </div>
          <Card className="h-fit p-5">
            <h2 className="mb-4 text-sm font-bold uppercase tracking-wider">
              {t("atsUi.application.contact")}
            </h2>
            <dl className="grid gap-4">
              <Field label={t("atsUi.application.email")}>
                {row.candidate.email ? (
                  <a
                    className="text-primary hover:underline"
                    href={`mailto:${row.candidate.email}`}
                  >
                    {row.candidate.email}
                  </a>
                ) : (
                  labels.noValue
                )}
              </Field>
              <ApplicationIntakeContact {...scope} />
              <Field label={t("atsUi.application.source")}>{sourceLabel(labels, row.source)}</Field>
              {created && (
                <Field label={t("atsUi.application.applied")}>
                  <RelativeTime iso={created} />
                </Field>
              )}
              <Field label={t("atsUi.application.updated")}>
                <RelativeTime iso={row.updatedAt} />
              </Field>
            </dl>
          </Card>
        </div>
      </TabPanel>
      <TabPanel id="interviews" idPrefix="application" active={tab === "interviews"}>
        {tab === "interviews" && (
          <ApplicationInterviews
            {...scope}
            canEdit={editable}
            interviewerOptions={interviewerOptions}
          />
        )}
      </TabPanel>
      <TabPanel id="notes" idPrefix="application" active={tab === "notes"}>
        {tab === "notes" && (
          <ApplicationNotes {...scope} canEdit={editable} interviewerOptions={interviewerOptions} />
        )}
      </TabPanel>
      <TabPanel id="activity" idPrefix="application" active={tab === "activity"}>
        <Card className="p-5">
          {row.history.length ? (
            <ApplicationActivity
              history={row.history}
              stages={vacancy.stages}
              labels={labels}
              reasons={reasons.data}
            />
          ) : (
            <EmptyState icon={UserX} title={t("atsUi.activity.empty")} />
          )}
        </Card>
      </TabPanel>
    </section>
  );
}
