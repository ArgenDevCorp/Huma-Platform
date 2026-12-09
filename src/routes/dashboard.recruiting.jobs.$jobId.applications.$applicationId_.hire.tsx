import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import {
  applicationLabels,
  candidateName,
} from "@/components/recruiting/application/application-ui";
import { NewHireWizard } from "@/components/new-hire-wizard";
import { PreboardingLinkDialog } from "@/components/onboarding/preboarding-link-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useT } from "@/lib/i18n";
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
  const spanish = lang === "es";
  const copy = spanish
    ? {
        title: "Preparar alta",
        start: "Abrir asistente de alta",
        complete: "Alta confirmada",
        record: "Ver legajo",
        fileNumber: "Legajo",
        unavailable: "El alta no está disponible para esta postulación.",
        conflict:
          "La postulación cambió. Revisa su etapa actual antes de confirmar el alta nuevamente.",
        capacity: "La vacante ya completó sus cupos. Puedes regresar a la postulación.",
      }
    : {
        title: "Prepare hire",
        start: "Open hire wizard",
        complete: "Hire confirmed",
        record: "View employee record",
        fileNumber: "Employee number",
        unavailable: "Hiring is unavailable for this application.",
        conflict: "The application changed. Review its current stage before confirming again.",
        capacity: "The job has no openings left. You can return to the application.",
      };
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
    vacancy.team.some((entry) => entry.userId === session.user.id && entry.access === "edit"),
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
      <div className="space-y-3 rounded-lg border p-5">
        <p role="alert">{labels.unavailable}</p>
        <Link
          to="/dashboard/recruiting/jobs"
          search={{ status: undefined }}
          className="text-sm text-primary hover:underline"
        >
          {labels.jobs}
        </Link>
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
  if (!vacancy || !application)
    return (
      <div role="status" aria-label={labels.loading}>
        <Skeleton className="h-48 w-full" />
      </div>
    );

  return (
    <section className="mx-auto max-w-3xl space-y-5">
      <Link
        to="/dashboard/recruiting/jobs/$jobId/applications/$applicationId"
        search={{ stageId: undefined, status: undefined, view: undefined }}
        params={{ jobId, applicationId }}
        className="text-sm text-primary hover:underline"
      >
        {labels.applications}
      </Link>
      <header className="space-y-2">
        <p className="text-sm text-muted-foreground">{vacancy.title}</p>
        <h1 className="text-2xl font-semibold tracking-tight">
          {copy.title} · {candidateName(application)}
        </h1>
        <Badge variant="outline">{labels.statuses[application.status]}</Badge>
      </header>
      {confirmedEmployeeId ? (
        <div role="status" className="space-y-3 rounded-lg border p-5">
          <p className="font-medium">{copy.complete}</p>
          {result && (
            <p className="text-sm">
              {copy.fileNumber} · {result.fileNumber}
            </p>
          )}
          {canManagePreboarding && (
            <Button variant="outline" onClick={() => setPreboardingOpen(true)}>
              {t("onboarding.checklist.preboardingLink")}
            </Button>
          )}
          {canReadRecord && (
            <Button asChild variant="outline">
              <Link to="/dashboard/people/$employeeId" params={{ employeeId: confirmedEmployeeId }}>
                {copy.record}
              </Link>
            </Button>
          )}
        </div>
      ) : canHire ? (
        <Button
          onClick={() => {
            expectedVersion.current = application.version;
            setOpen(true);
          }}
        >
          {copy.start}
        </Button>
      ) : (
        <p role="status">{copy.unavailable}</p>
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
