import { humaHead } from "@/lib/page-head";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import {
  applicationLabels,
  candidateName,
  stageMoves,
} from "@/components/recruiting/application/application-ui";
import {
  BackLink,
  EmptyState,
  Field,
  InitialsAvatar,
  RecruitingPageHeader,
  StageBadge,
} from "@/components/recruiting/recruiting-ui";
import { Card } from "@/components/ui/card";
import { BadgeCheck, ClipboardList, Users } from "lucide-react";
import { listRecruitingApplicationsFn } from "@/lib/recruiting-applications.functions";
import { NewHireWizard } from "@/components/new-hire-wizard";
import { PreboardingLinkDialog } from "@/components/onboarding/preboarding-link-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { translate, useT } from "@/lib/i18n";
import atsEn from "@/locales/en/ats";
import atsEs from "@/locales/es/ats";
import { useModuleAccess } from "@/lib/people/hooks";
import { peopleKeys } from "@/lib/people/queries";
import type { HireInput } from "@/lib/people/schemas";
import { peopleErrorCode } from "@/lib/people/types";
import { getRecruitingApplicationFn } from "@/lib/recruiting-applications.functions";
import { confirmRecruitingHireFn } from "@/lib/recruiting-hire.functions";
import { recruitingApplicationKeys } from "@/lib/recruiting/application-queries";
import { recruitingApplicationInputSchema } from "@/lib/recruiting/application-schemas";
import { recruitingJobKeys, recruitingJobQuery } from "@/lib/recruiting/job-queries";

type Result = Awaited<ReturnType<typeof confirmRecruitingHireFn>>;

export const Route = createFileRoute(
  "/dashboard/recruiting/jobs/$jobId/applications/$applicationId_/hire",
)({
  head: () => humaHead(translate("ats.titles.hire"), translate("ats.titles.description")),
  component: HirePage,
});

function HirePage() {
  const { jobId, applicationId } = Route.useParams();
  const { session } = Route.useRouteContext();
  return (
    <HireContent key={`${session.activeOrganizationId}:${session.user.id}:${applicationId}`} />
  );
}

function HireContent() {
  const { jobId, applicationId } = Route.useParams();
  const { session } = Route.useRouteContext();
  const { lang, t } = useT();
  const labels = applicationLabels(lang);
  const copy = (lang === "es" ? atsEs : atsEn).hire;
  const access = useModuleAccess();
  const orgId = session.activeOrganizationId ?? "";
  const validScope = recruitingApplicationInputSchema.safeParse({
    orgId,
    jobId,
    applicationId,
  }).success;
  const canRead = validScope && (access.recruiting === "view" || access.recruiting === "edit");
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [preboardingOpen, setPreboardingOpen] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [result, setResult] = useState<Result>();
  const expectedVersion = useRef<number | undefined>(undefined);
  const job = useQuery({
    ...recruitingJobQuery(orgId, jobId),
    enabled: canRead,
    retry: false,
    gcTime: 0,
  });
  const detail = useQuery({
    queryKey: [...recruitingApplicationKeys.detail(orgId, jobId, applicationId), session.user.id],
    queryFn: () => getRecruitingApplicationFn({ data: { orgId, jobId, applicationId } }),
    enabled: canRead,
    retry: false,
    gcTime: 0,
  });
  const hired = useQuery({
    queryKey: [...recruitingApplicationKeys.job(orgId, jobId), "hired-count", session.user.id],
    queryFn: () =>
      listRecruitingApplicationsFn({ data: { orgId, jobId, status: "hired", limit: 100 } }),
    enabled: canRead,
    retry: false,
    gcTime: 0,
  });
  const vacancy = job.data;
  const application = detail.data;
  const canHire = Boolean(
    vacancy &&
    application &&
    !blocked &&
    (vacancy.status === "open" || vacancy.status === "paused") &&
    application.status === "active" &&
    (access.records === "edit" || access.payroll === "edit") &&
    access.recruiting === "edit" &&
    vacancy.myAccess === "edit",
  );
  const restricted = [job.error, detail.error].some(
    (error) => error && ["forbidden", "not_found"].includes(peopleErrorCode(error)),
  );
  const canManagePreboarding = access.onboarding === "edit" || access.payroll === "edit";
  const canReadRecord =
    access.records === "view" ||
    access.records === "edit" ||
    access.payroll === "view" ||
    access.payroll === "edit";
  const confirmedEmployeeId =
    result?.id ?? (application?.status === "hired" ? application.employeeId : undefined);

  async function confirm(hire: HireInput) {
    if (!canHire || !expectedVersion.current) throw new Error("forbidden");
    try {
      const response = await confirmRecruitingHireFn({
        data: {
          orgId,
          jobId,
          applicationId,
          expectedVersion: expectedVersion.current,
          hire,
        },
      });
      setResult(response);
      void queryClient.invalidateQueries({
        queryKey: recruitingApplicationKeys.job(orgId, jobId),
      });
      void queryClient.invalidateQueries({
        queryKey: recruitingJobKeys.root(orgId),
      });
      void queryClient.invalidateQueries({ queryKey: peopleKeys.all(orgId) });
      return response;
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      if (code === "conflict") {
        const latest = await detail.refetch();
        const current = latest.data;
        if (!latest.isError && current?.status === "active") {
          expectedVersion.current = current.version;
          const stage = vacancy?.stages.find((entry) => entry.id === current.stageId)?.name;
          throw new Error(stage ? `${copy.conflict} ${labels.stages} · ${stage}` : copy.conflict, {
            cause: error,
          });
        }
      }
      if (code === "forbidden" || code === "not_found") {
        setBlocked(true);
        void job.refetch();
        void detail.refetch();
      }
      throw error;
    }
  }

  function describeError(error: unknown) {
    const code = error instanceof Error ? error.message : "";
    if (code.startsWith(copy.conflict)) return code;
    if (code === "capacity_reached") return copy.capacity;
    if (code === "conflict") return copy.conflict;
    if (code === "forbidden" || code === "not_found") return labels.unavailable;
    return code === "invalid" ? labels.invalid : labels.failed;
  }

  if (!canRead || restricted)
    return (
      <EmptyState
        role="alert"
        icon={Users}
        title={labels.unavailable}
        action={
          <Button asChild variant="outline">
            <Link to="/dashboard/recruiting/jobs" search={{ status: undefined }}>
              {labels.jobs}
            </Link>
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
  if (!vacancy || !application)
    return (
      <div role="status" aria-label={labels.loading}>
        <Skeleton className="h-48 w-full" />
      </div>
    );

  const name = candidateName(application);
  const stage =
    vacancy.stages.find((entry) => entry.id === application.stageId)?.name ?? labels.unknownStage;
  const free =
    hired.data && !hired.data.nextCursor
      ? Math.max(0, vacancy.capacity - hired.data.items.length)
      : undefined;
  const ready = stageMoves(application, vacancy.stages).readyToHire;

  return (
    <section className="space-y-6">
      <RecruitingPageHeader
        back={
          <BackLink
            to="/dashboard/recruiting/jobs/$jobId/applications/$applicationId"
            search={{ stageId: undefined, status: undefined, view: undefined }}
            params={{ jobId, applicationId }}
          >
            {t("atsUi.application.back", { job: name })}
          </BackLink>
        }
        title={t("atsUi.hire.title")}
        subtitle={t("atsUi.hire.subtitle", { candidate: name, job: vacancy.title })}
      />
      {confirmedEmployeeId ? (
        <Card role="status" className="max-w-3xl space-y-4 p-6">
          <p className="flex items-center gap-2 text-lg font-semibold">
            <BadgeCheck className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            {copy.complete}
          </p>
          {result && (
            <p className="text-sm">
              {copy.fileNumber} · {result.fileNumber}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {canReadRecord && (
              <Button asChild>
                <Link
                  to="/dashboard/people/$employeeId"
                  params={{ employeeId: confirmedEmployeeId }}
                >
                  {copy.record}
                </Link>
              </Button>
            )}
            {canManagePreboarding && (
              <Button variant="outline" onClick={() => setPreboardingOpen(true)}>
                {t("onboarding.checklist.preboardingLink")}
              </Button>
            )}
          </div>
        </Card>
      ) : (
        <div className="grid max-w-4xl gap-4 md:grid-cols-2">
          <Card className="space-y-4 p-6">
            <h2 className="text-sm font-bold uppercase tracking-wider">
              {t("atsUi.hire.summary")}
            </h2>
            <div className="flex items-center gap-3">
              <InitialsAvatar name={name} size="lg" />
              <div className="min-w-0">
                <p className="font-semibold wrap-anywhere">{name}</p>
                {application.candidate.email && (
                  <p className="truncate text-sm text-muted-foreground">
                    {application.candidate.email}
                  </p>
                )}
              </div>
            </div>
            <dl className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Field label={t("atsUi.hire.position")}>{vacancy.title}</Field>
              </div>
              <Field label={t("atsUi.hire.stage")}>
                <StageBadge status={application.status} name={stage} />
              </Field>
              <Field label={t("atsUi.hire.openings")}>
                {free === undefined
                  ? "—"
                  : t("atsUi.hire.openingsValue", { free, total: vacancy.capacity })}
              </Field>
            </dl>
          </Card>
          <Card className="flex flex-col gap-4 p-6">
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider">
              <ClipboardList className="h-4 w-4" aria-hidden="true" />
              {t("atsUi.hire.whatNext")}
            </h2>
            <p className="text-sm text-muted-foreground">{t("atsUi.hire.whatNextBody")}</p>
            {!ready && canHire && (
              <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                {t("atsUi.hire.notOffer")}
              </p>
            )}
            <div className="mt-auto">
              {canHire ? (
                <Button
                  onClick={() => {
                    expectedVersion.current = application.version;
                    setOpen(true);
                  }}
                >
                  {t("atsUi.hire.start")}
                </Button>
              ) : (
                <p role="status" className="text-sm">
                  {copy.unavailable}
                </p>
              )}
            </div>
          </Card>
        </div>
      )}
      {confirmedEmployeeId && canManagePreboarding && preboardingOpen && (
        <PreboardingLinkDialog
          key={confirmedEmployeeId}
          employeeId={confirmedEmployeeId}
          onClose={() => setPreboardingOpen(false)}
          separateDelivery
        />
      )}
      {open && canHire && (
        <NewHireWizard
          open={open}
          onOpenChange={setOpen}
          recruiting={{
            initial: {
              firstName: application.candidate.firstName,
              lastName: application.candidate.lastName,
              personalEmail: application.candidate.email ?? "",
              role: vacancy.title,
            },
            canStartOnboarding: access.onboarding === "edit",
            confirm,
            describeError,
          }}
        />
      )}
    </section>
  );
}
