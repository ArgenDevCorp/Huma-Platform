import { PostingEditor } from "@/components/recruiting/jobs/posting-editor";
import { PublicFormEditor } from "@/components/recruiting/jobs/public-form-editor";
import { useQuery } from "@tanstack/react-query";
import { Link, useBlocker, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Briefcase, Ellipsis, Pause, Play, Users } from "lucide-react";
import { toast } from "sonner";
import {
  ConfirmAction,
  JobDataSection,
  JobStagesSection,
  JobTeamSection,
  type EditCommand,
  type JobEditorCommand,
  type JobEditorValue,
  type JobSnapshot,
} from "@/components/recruiting/jobs/job-editor";
import { atsJobs as jobsEn } from "@/locales/en/atsJobs";
import { atsJobs as jobsEs } from "@/locales/es/atsJobs";
import {
  BackLink,
  EmptyState,
  JobStatusBadge,
  RecruitingPageHeader,
  TabPanel,
  UnderlineTabs,
} from "@/components/recruiting/recruiting-ui";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useT } from "@/lib/i18n";
import { useModuleAccess } from "@/lib/people/hooks";
import { peopleErrorCode } from "@/lib/people/types";
import {
  getRecruitingJobFn,
  listRecruitingDepartmentsFn,
  listRecruitingLocationsFn,
} from "@/lib/recruiting-jobs.functions";
import { recruitingJobKeys, useRecruitingJobCommand } from "@/lib/recruiting/job-queries";
import { recruitingJobInputSchema, type RecruitingJobCommand } from "@/lib/recruiting/job-schemas";
import { atsJobEditor as en } from "@/locales/en/atsJobEditor";
import { atsJobEditor as es } from "@/locales/es/atsJobEditor";
import type { ClientSession } from "@/lib/auth.functions";
import { rebaseDraft } from "@/lib/recruiting/job-draft";
import { leavesPage } from "@/lib/navigation-guard";
import { editorStatusActions, type JobOperation } from "@/lib/recruiting/job-actions";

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
    case "pause":
      return { ...target, action: "set_status", status: "paused" };
    case "close":
    case "discard":
      return { ...target, action: "set_status", status: "closed" };
    case "deleteStage":
      return { ...target, action: "delete_stage", stageId: command.stageId };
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
  tab?: EditorTab;
  onTabChange?: (tab: EditorTab) => void;
};
export type EditorTab = "data" | "team" | "stages" | "posting" | "form";
const CIRCUIT = ["screening", "interview", "offer", "hired", "rejected"] as const;
/** `base`: the saved values the edits started from, to rebase them after a conflict. */
type Draft = { value: JobEditorValue; version?: number; base?: JobEditorValue };

export function RecruitingJobEditorPage({ session, jobId, tab = "data", onTabChange }: Props) {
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
  const locations = useQuery({
    queryKey: ["recruiting-locations", orgId, session.user.id],
    queryFn: () => listRecruitingLocationsFn({ data: { orgId } }),
    enabled: Boolean(orgId) && (access === "view" || access === "edit"),
    retry: false,
  });
  const departments = useQuery({
    queryKey: ["recruiting-departments", orgId, session.user.id],
    queryFn: () => listRecruitingDepartmentsFn({ data: { orgId } }),
    enabled: Boolean(orgId) && (access === "view" || access === "edit"),
    retry: false,
  });
  const mutation = useRecruitingJobCommand();
  const running = useRef(false);
  const [draft, setDraft] = useState<Draft>();
  const [conflict, setConflict] = useState<Detail>();
  const [error, setError] = useState<string>();
  const [revoked, setRevoked] = useState(false);
  const [needsReview, setNeedsReview] = useState(false);
  const [postingDirty, setPostingDirty] = useState(false);
  const [formDirty, setFormDirty] = useState(false);
  const [statusAction, setStatusAction] = useState<JobOperation>();

  const job = detail.data;
  // Archived locations are only kept for the vacancy that already has one (like holidays).
  const locationOptions = locations.data
    ?.filter((location) => !location.archived || location.id === job?.locationId)
    .map((location) => ({
      id: location.id,
      label: [location.city, location.country].filter(Boolean).join(", "),
    }));
  // Same rule for areas: an archived one stays only on the vacancy that has it.
  const departmentOptions = departments.data
    ?.filter((department) => !department.archived || department.id === job?.departmentId)
    .map((department) => ({ id: department.id, label: department.name }));
  // The owner must be able to see the vacancy: the UI offers its team plus whoever is the owner
  // now (the database also accepts any owner/admin; add them to the team to pick them here).
  const ownerOptions = job
    ? [
        ...job.team.map((member) => ({ id: member.userId, label: member.displayName })),
        ...(job.ownerUserId && !job.team.some((member) => member.userId === job.ownerUserId)
          ? [{ id: job.ownerUserId, label: job.ownerName ?? labels.unknown }]
          : []),
      ]
    : undefined;
  const editorValue = (source?: JobSnapshot["job"]): JobEditorValue => ({
    title: source?.title ?? "",
    description: source?.description ?? "",
    capacity: String(source?.capacity ?? 1),
    locationId: source?.locationId ?? "",
    departmentId: source?.departmentId ?? "",
    ownerUserId: source?.ownerUserId ?? "",
    appliedStageName:
      source?.stages.find((stage) => stage.type === "applied")?.name ?? labels.stageTypes.applied,
  });
  const baseline = editorValue(job);
  const value = draft?.value ?? baseline;
  const dirty = Object.keys(baseline).some(
    (field) => value[field as keyof JobEditorValue] !== baseline[field as keyof JobEditorValue],
  );
  const editable = !revoked && !!orgId && access === "edit" && (!jobId || job?.myAccess === "edit");
  // A closed vacancy cannot be saved any more: leftover drafts are not worth a prompt (ATS-14).
  const guarded = editable && job?.status !== "closed" && job?.status !== "archived";
  useBlocker({
    // Changing tabs keeps every panel mounted with its draft: only leaving the vacancy asks.
    shouldBlockFn: ({ current, next }) =>
      leavesPage(current, next) &&
      guarded &&
      (dirty || postingDirty || formDirty || running.current) &&
      !window.confirm(labels.discardDescription),
    enableBeforeUnload: guarded && (dirty || postingDirty || formDirty || mutation.isPending),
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
      <EmptyState
        role="alert"
        icon={Briefcase}
        title={viewError}
        action={
          <>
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
          </>
        }
      />
    );
  if (jobId && !job) return <Skeleton className="h-72 w-full" />;

  function project(confirmed: Detail) {
    return {
      job: confirmed,
      version: confirmed.version,
      ownerName: confirmed.ownerName ?? undefined,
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
      if (result.kind === "stage_in_use") {
        toast.error(t("atsUi.editor.stageInUse"));
        await detail.refetch();
        return;
      }
      if (command.type === "discard") {
        // ATS-04: the discarded draft leaves the active list; back to it.
        toast.success(t("atsUi.editor.discarded"));
        await navigate({
          to: "/dashboard/recruiting/jobs",
          search: { status: undefined },
          ignoreBlocker: true,
        });
        return;
      }
      if (command.type === "create") {
        toast.success(t("atsUi.editor.created"));
        await navigate({
          to: "/dashboard/recruiting/jobs/$jobId/edit",
          params: { jobId: result.job.id },
          replace: true,
          ignoreBlocker: true,
        });
        return;
      }
      toast.success(
        command.type === "setTeam" || command.type === "removeTeam"
          ? t("atsUi.editor.teamSaved")
          : command.type === "saveStage" || command.type === "reorderStages"
            ? t("atsUi.editor.stageSaved")
            : command.type === "deleteStage"
              ? t("atsUi.editor.stageDeleted")
              : command.type === "close"
                ? t("atsUi.editor.closed")
                : t("atsUi.common.saved"),
      );
      // Closing drops the Datos draft too: a closed vacancy cannot save it.
      if (command.type === "update" || command.type === "close") setDraft(undefined);
      else {
        setDraft((previous) =>
          previous && previous.version === command.expectedVersion
            ? { ...previous, version: result.job.version }
            : previous,
        );
      }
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

  const snapshot = job ? project(job) : undefined;
  const conflictSnapshot = conflict ? project(conflict) : undefined;
  const blocked = !editable || mutation.isPending || Boolean(conflict);
  const dispatch = (command: EditCommand) => {
    if (!snapshot || blocked) return;
    void handle({ ...command, jobId: snapshot.job.id, expectedVersion: snapshot.version });
  };
  const sectionProps = {
    locale: lang,
    snapshot,
    editable,
    pending: mutation.isPending,
    blocked,
    dispatch,
  };
  const status = job?.status;
  const statusActions = editorStatusActions(status ?? "closed", editable);
  const statusLabel = (operation: JobOperation) =>
    operation === "open"
      ? labels.open
      : operation === "pause"
        ? t("atsUi.editor.pause")
        : operation === "close"
          ? t("atsUi.editor.close")
          : t("atsUi.editor.discard");
  const statusDescription = (operation: JobOperation) =>
    operation === "open"
      ? labels.confirmOpen
      : operation === "pause"
        ? t("atsUi.editor.pauseDescription")
        : operation === "close"
          ? t("atsUi.editor.closeDescription")
          : t("atsUi.editor.discardDescription");
  const tabs = (
    [
      { id: "data", label: t("atsUi.editor.tabs.data") },
      { id: "team", label: t("atsUi.editor.tabs.team") },
      { id: "stages", label: t("atsUi.editor.tabs.stages") },
      { id: "posting", label: t("atsUi.editor.tabs.posting") },
      { id: "form", label: t("atsUi.editor.tabs.form") },
    ] as const
  ).filter((entry) => job || entry.id === "data");
  const current = job ? tab : "data";

  return (
    <section className="space-y-6 pb-20 lg:pb-0">
      <RecruitingPageHeader
        back={
          <BackLink to="/dashboard/recruiting/jobs" search={{ status: undefined }}>
            {t("atsUi.editor.backToJobs")}
          </BackLink>
        }
        title={job ? job.title : t("atsUi.editor.newTitle")}
        size={job ? "md" : "lg"}
        subtitle={
          job && status ? t(`atsUi.editor.status.${status}`) : t("atsUi.editor.newSubtitle")
        }
        badges={
          job &&
          status && (
            <JobStatusBadge
              status={status}
              label={(lang === "es" ? jobsEs : jobsEn).statuses[status]}
            />
          )
        }
        actions={
          job && (
            <>
              <Button asChild variant="outline">
                <Link
                  to="/dashboard/recruiting/jobs/$jobId/applications"
                  params={{ jobId: job.id }}
                  search={{ stageId: undefined, status: undefined, view: undefined }}
                >
                  <Users aria-hidden="true" />
                  {t("atsUi.editor.applications")}
                </Link>
              </Button>
              {statusActions.primary === "pause" && (
                <Button
                  variant="outline"
                  disabled={blocked}
                  onClick={() => setStatusAction("pause")}
                >
                  <Pause aria-hidden="true" />
                  {t("atsUi.editor.pause")}
                </Button>
              )}
              {statusActions.primary === "open" && (
                <Button
                  disabled={blocked || dirty}
                  title={dirty ? t("atsUi.editor.saveFirst") : undefined}
                  onClick={() => setStatusAction("open")}
                >
                  <Play aria-hidden="true" />
                  {labels.open}
                </Button>
              )}
              {statusActions.secondary.length > 0 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="icon"
                      disabled={blocked}
                      aria-label={t("atsUi.editor.moreActions")}
                    >
                      <Ellipsis aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {statusActions.secondary.map((operation) => (
                      <DropdownMenuItem
                        key={operation}
                        className="text-red-700 focus:text-red-800"
                        onSelect={() => setStatusAction(operation)}
                      >
                        {statusLabel(operation)}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </>
          )
        }
      />
      {editable && dirty && (status === "draft" || status === "paused") && (
        <p className="text-sm text-muted-foreground">{t("atsUi.editor.saveFirst")}</p>
      )}
      {job && !editable && (
        <p role="status" className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">
          {t("atsUi.editor.readOnlyHint")}
        </p>
      )}
      {needsReview && !conflict && (
        <Button variant="outline" onClick={() => void refreshConflict()}>
          {retry}
        </Button>
      )}
      {job && (
        <UnderlineTabs
          tabs={tabs}
          value={current}
          onChange={(next) => onTabChange?.(next)}
          label={job.title}
          idPrefix="job-editor"
        />
      )}
      <TabPanel id="data" idPrefix="job-editor" active={current === "data"}>
        <JobDataSection
          locale={lang}
          value={value}
          snapshot={snapshot}
          editable={editable}
          dirty={dirty}
          pending={mutation.isPending}
          blocked={blocked}
          error={error}
          conflict={conflictSnapshot}
          locations={locationOptions}
          onRetryLocations={locations.isError ? () => void locations.refetch() : undefined}
          departments={departmentOptions}
          onRetryDepartments={departments.isError ? () => void departments.refetch() : undefined}
          owners={ownerOptions}
          onChange={(next) => {
            setDraft((previous) => ({
              value: next,
              version: previous?.version ?? job?.version,
              base: previous?.base ?? baseline,
            }));
          }}
          onSave={(fields) => {
            if (snapshot) dispatch({ type: "update", fields });
            else
              void handle({
                type: "create",
                fields: {
                  ...fields,
                  appliedStageName: t("atsUi.stages.applied"),
                  // Suggested circuit, created with the vacancy (one command) and editable later.
                  stages: CIRCUIT.map((type) => ({ name: t(`atsUi.stages.${type}`), type })),
                },
              });
          }}
          onReviewConflict={(reviewed) => {
            // Keep only what the user changed: fields left alone take the latest values
            // (another person's new area or owner is not silently reverted).
            const latest = editorValue(reviewed.job);
            setDraft((previous) =>
              previous
                ? {
                    value: rebaseDraft(previous.value, previous.base ?? latest, latest),
                    version: reviewed.version,
                    base: latest,
                  }
                : previous,
            );
            setConflict(undefined);
            setNeedsReview(false);
            setError(undefined);
          }}
        />
      </TabPanel>
      {job && (
        <>
          <TabPanel id="team" idPrefix="job-editor" active={current === "team"}>
            <JobTeamSection
              {...sectionProps}
              members={job.candidates.map(({ userId, displayName }) => ({
                userId,
                label: displayName,
              }))}
              canManageMembers={isOrgAdmin}
            />
          </TabPanel>
          <TabPanel id="stages" idPrefix="job-editor" active={current === "stages"}>
            <JobStagesSection {...sectionProps} />
          </TabPanel>
          <TabPanel id="posting" idPrefix="job-editor" active={current === "posting"}>
            <PostingEditor
              // Closing unpublishes the posting: remount to drop its draft (pausing keeps it).
              key={`${job.id}:${editable}:${job.status === "closed"}`}
              readOnly={!editable}
              orgId={orgId}
              jobId={job.id}
              userId={session.user.id}
              orgSlug={
                session.memberships.find((member) => member.organizationId === orgId)
                  ?.organizationSlug
              }
              defaultTitle={job.title}
              jobStatus={job.status}
              canConfigure={isOrgAdmin}
              timeZone={
                session.memberships.find((member) => member.organizationId === orgId)
                  ?.organizationTimezone
              }
              onDirtyChange={setPostingDirty}
              onGoToForm={() => onTabChange?.("form")}
            />
          </TabPanel>
          <TabPanel id="form" idPrefix="job-editor" active={current === "form"}>
            <PublicFormEditor
              key={`form-${job.id}:${editable}:${job.status === "closed"}`}
              readOnly={!editable}
              orgId={orgId}
              jobId={job.id}
              userId={session.user.id}
              onDirtyChange={setFormDirty}
              onGoToPosting={() => onTabChange?.("posting")}
            />
          </TabPanel>
        </>
      )}
      <ConfirmAction
        open={Boolean(statusAction)}
        onOpenChange={(open) => !open && setStatusAction(undefined)}
        title={statusAction ? `${statusLabel(statusAction)} «${job?.title ?? ""}»` : ""}
        description={statusAction ? statusDescription(statusAction) : ""}
        action={statusAction ? statusLabel(statusAction) : ""}
        destructive={statusAction === "close" || statusAction === "discard"}
        cancel={labels.cancel}
        onConfirm={() => {
          if (statusAction) dispatch({ type: statusAction });
          setStatusAction(undefined);
        }}
      />
    </section>
  );
}
