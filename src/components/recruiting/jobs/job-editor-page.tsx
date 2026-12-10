import { PostingEditor } from "@/components/recruiting/jobs/posting-editor";
import { PublicFormEditor } from "@/components/recruiting/jobs/public-form-editor";
import { useQuery } from "@tanstack/react-query";
import { Link, useBlocker, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import {
  JobEditor,
  type JobEditorCommand,
  type JobEditorValue,
} from "@/components/recruiting/jobs/job-editor";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useT } from "@/lib/i18n";
import { useModuleAccess } from "@/lib/people/hooks";
import { peopleErrorCode } from "@/lib/people/types";
import { getRecruitingJobFn } from "@/lib/recruiting-jobs.functions";
import { recruitingJobKeys, useRecruitingJobCommand } from "@/lib/recruiting/job-queries";
import { recruitingJobInputSchema, type RecruitingJobCommand } from "@/lib/recruiting/job-schemas";
import { atsJobEditor as en } from "@/locales/en/atsJobEditor";
import { atsJobEditor as es } from "@/locales/es/atsJobEditor";
import type { ClientSession } from "@/lib/auth.functions";

type Detail = Awaited<ReturnType<typeof getRecruitingJobFn>>;

function toCommand(orgId: string, command: JobEditorCommand): RecruitingJobCommand {
  if (command.type === "create") return { orgId, action: "create", ...command.fields };

  const target = {
    orgId,
    jobId: command.jobId,
    expectedVersion: command.expectedVersion,
  };
  switch (command.type) {
    case "update":
      return { ...target, action: "update", ...command.fields };
    case "open":
      return { ...target, action: "set_status", status: "open" };
    case "saveStage":
      return {
        ...target,
        action: "save_stage",
        stageId: command.stageId ?? null,
        name: command.name,
        type: command.stageType,
      };
    case "reorderStages":
      return {
        ...target,
        action: "reorder_stages",
        stageIds: command.stageIds,
      };
    case "setTeam":
      return {
        ...target,
        action: "set_team_member",
        userId: command.userId,
        assignment: { role: command.role, access: command.access },
      };
    case "removeTeam":
      return {
        ...target,
        action: "set_team_member",
        userId: command.userId,
        assignment: null,
      };
  }
}

type Props = {
  session: Pick<ClientSession, "user" | "profile" | "activeOrganizationId" | "memberships">;
  jobId?: string;
};
type Draft = { value: JobEditorValue; version?: number };

export function RecruitingJobEditorPage({ session, jobId }: Props) {
  const { lang, t } = useT();
  const labels = lang === "es" ? es : en;
  const retry = t("ats.common.retry");
  const navigate = useNavigate();
  const access = useModuleAccess().recruiting;
  const orgId = session.activeOrganizationId ?? "";
  const memberRole = session.memberships.find((member) => member.organizationId === orgId)?.role;
  const isOrgAdmin = memberRole === "owner" || memberRole === "admin";
  const validTarget = Boolean(
    jobId && recruitingJobInputSchema.safeParse({ orgId, jobId }).success,
  );
  const canRead = validTarget && (access === "view" || access === "edit");
  const detail = useQuery({
    queryKey: [...recruitingJobKeys.detail(orgId, jobId ?? ""), session.user.id],
    queryFn: () => getRecruitingJobFn({ data: { orgId, jobId: jobId ?? "" } }),
    enabled: canRead,
    retry: false,
    gcTime: 0,
  });
  const mutation = useRecruitingJobCommand();
  const running = useRef(false);
  const [draft, setDraft] = useState<Draft>();
  const [conflict, setConflict] = useState<Detail>();
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [revoked, setRevoked] = useState(false);
  const [needsReview, setNeedsReview] = useState(false);

  const job = detail.data;
  const baseline = {
    title: job?.title ?? "",
    description: job?.description ?? "",
    capacity: String(job?.capacity ?? 1),
    appliedStageName:
      job?.stages.find((stage) => stage.type === "applied")?.name ?? labels.stageTypes.applied,
  };
  const value = draft?.value ?? baseline;
  const dirty = Object.keys(baseline).some(
    (field) => value[field as keyof JobEditorValue] !== baseline[field as keyof JobEditorValue],
  );
  const editable = !revoked && !!orgId && access === "edit" && (!jobId || job?.myAccess === "edit");
  useBlocker({
    shouldBlockFn: () =>
      editable && (dirty || running.current) && !window.confirm(labels.discardDescription),
    enableBeforeUnload: editable && (dirty || mutation.isPending),
  });

  const back = () =>
    void navigate({
      to: "/dashboard/recruiting/jobs",
      search: { status: undefined },
      ignoreBlocker: true,
    });
  let viewError: string | undefined;
  if (!orgId || revoked || (jobId ? !canRead : !editable)) viewError = t("ats.common.unavailable");
  else if (detail.isError) {
    const code = peopleErrorCode(detail.error);
    viewError =
      code === "not_found" || code === "forbidden" ? t("ats.common.unavailable") : labels.error;
  }
  if (viewError)
    return (
      <section className="space-y-3 rounded-lg border p-5">
        <p role="alert">{viewError}</p>
        {viewError === labels.error && (
          <Button variant="outline" onClick={() => void detail.refetch()}>
            {retry}
          </Button>
        )}
        <Button variant="outline" asChild>
          <Link to="/dashboard/recruiting/jobs" search={{ status: undefined }}>
            {labels.back}
          </Link>
        </Button>
      </section>
    );
  if (jobId && !job) return <Skeleton className="mx-auto h-72 max-w-4xl" />;

  function project(confirmed: Detail) {
    return {
      job: confirmed,
      version: confirmed.version,
      team: confirmed.team.map((member) => {
        const isSelf = member.userId === session.user.id;
        // Same rule as recruiting_set_job_team_member: only owners and admins may remove
        // themselves or lower their own access.
        return {
          ...member,
          label: member.displayName,
          isSelf,
          canRemove: !isSelf || isOrgAdmin,
          canChangeAccess: !isSelf || isOrgAdmin,
        };
      }),
    };
  }

  async function handle(command: JobEditorCommand) {
    if (!editable || running.current || needsReview) return;
    running.current = true;
    setSaved(false);
    setError(undefined);
    const input = toCommand(
      orgId,
      command.type === "update" && draft?.version
        ? { ...command, expectedVersion: draft.version }
        : command,
    );
    try {
      const result = await mutation.mutateAsync(input);
      if (result.kind === "conflict") {
        setNeedsReview(true);
        await refreshConflict();
        return;
      }
      if (command.type === "create") {
        await navigate({
          to: "/dashboard/recruiting/jobs/$jobId/edit",
          params: { jobId: result.job.id },
          replace: true,
          ignoreBlocker: true,
        });
        return;
      }
      if (command.type === "update") setDraft(undefined);
      else {
        setDraft((previous) =>
          previous && previous.version === command.expectedVersion
            ? { ...previous, version: result.job.version }
            : previous,
        );
      }
      setSaved(true);
    } catch (cause) {
      const code = peopleErrorCode(cause);
      if (code === "forbidden" || code === "not_found") setRevoked(true);
      else setError(labels.error);
    } finally {
      running.current = false;
    }
  }

  async function refreshConflict() {
    const refreshed = await detail.refetch();
    if (refreshed.data && !refreshed.isError) setConflict(refreshed.data);
    else setError(labels.conflict);
  }

  return (
    <>
      {needsReview && !conflict && (
        <Button variant="outline" onClick={() => void refreshConflict()}>
          {retry}
        </Button>
      )}
      <JobEditor
        locale={lang}
        value={value}
        snapshot={job ? project(job) : undefined}
        conflict={conflict ? project(conflict) : undefined}
        members={job?.candidates.map(({ userId, displayName }) => ({ userId, label: displayName }))}
        editable={editable}
        canManageTeam={editable}
        canOpen={editable}
        pending={mutation.isPending}
        saved={saved}
        error={error}
        dirty={dirty}
        onChange={(next) => {
          setDraft((previous) => ({
            value: next,
            version: previous?.version ?? job?.version,
          }));
          setSaved(false);
        }}
        onCommand={(command) => void handle(command)}
        onReviewConflict={(reviewed) => {
          setDraft((previous) =>
            previous ? { ...previous, version: reviewed.version } : previous,
          );
          setConflict(undefined);
          setNeedsReview(false);
          setError(undefined);
        }}
        onBack={back}
      />
      {job && editable && (
        <PostingEditor
          key={job.id}
          orgId={orgId}
          jobId={job.id}
          userId={session.user.id}
          orgSlug={
            session.memberships.find((member) => member.organizationId === orgId)?.organizationSlug
          }
          defaultTitle={job.title}
          canPublish={job.status === "open"}
          jobStatus={job.status}
          canConfigure={isOrgAdmin}
        />
      )}
      {job && editable && (
        <PublicFormEditor
          key={`form-${job.id}`}
          orgId={orgId}
          jobId={job.id}
          userId={session.user.id}
        />
      )}
    </>
  );
}
