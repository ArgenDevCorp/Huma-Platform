import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, Ellipsis, Plus, Trash2, UserMinus, UserPlus } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { InitialsAvatar, SaveBar, ToneBadge } from "@/components/recruiting/recruiting-ui";
import { type RecruitingJobDetail } from "@/lib/recruiting/contracts";
import { newStageTypes, stageDeletable } from "@/lib/recruiting/stages";
import { translate } from "@/lib/i18n";
import { atsJobEditor as en } from "@/locales/en/atsJobEditor";
import { atsJobEditor as es } from "@/locales/es/atsJobEditor";

type Stage = RecruitingJobDetail["stages"][number];
type Labels = typeof es;
type TeamRole = keyof Labels["roles"];
type TeamAccess = keyof Labels["accessOptions"];
type TeamMember = {
  userId: string;
  label: string;
  role: TeamRole;
  access: TeamAccess;
  canRemove?: boolean;
  /** The signed-in user's own row. */
  isSelf?: boolean;
  /** False on your own row unless you are owner/admin: the database rejects lowering it. */
  canChangeAccess?: boolean;
};
export type JobSnapshot = {
  job: RecruitingJobDetail;
  version: number;
  ownerName?: string;
  team: readonly TeamMember[];
};

export type JobEditorValue = {
  title: string;
  description: string;
  capacity: string;
  /** "" when the vacancy has no location. */
  locationId: string;
  /** "" when the vacancy has no area. */
  departmentId: string;
  /** Hiring owner; "" keeps the current one. */
  ownerUserId: string;
  appliedStageName: string;
};

type JobFields = {
  title: string;
  description: string | null;
  capacity: number;
  locationId: string | null;
  departmentId: string | null;
  /** Update only: null keeps the current owner. */
  ownerUserId?: string | null;
};
export type JobLocationOption = { id: string; label: string };
export type EditCommand =
  | { type: "update"; fields: JobFields }
  | { type: "open" }
  | { type: "pause" }
  | { type: "close" }
  | { type: "discard" }
  | { type: "deleteStage"; stageId: string }
  | {
      type: "saveStage";
      stageId?: string;
      stageType: Stage["type"];
      name: string;
    }
  | { type: "reorderStages"; stageIds: string[] }
  | { type: "setTeam"; userId: string; role: TeamRole; access: TeamAccess }
  | { type: "removeTeam"; userId: string };

export type JobEditorCommand =
  | {
      type: "create";
      fields: JobFields & {
        appliedStageName: string;
        stages?: { name: string; type: Exclude<Stage["type"], "applied"> }[];
      };
    }
  | (EditCommand & { jobId: string; expectedVersion: number });

export type JobEditorTab = "data" | "team" | "stages";

type SectionProps = {
  locale: "es" | "en";
  snapshot?: JobSnapshot;
  editable: boolean;
  pending?: boolean;
  blocked: boolean;
  dispatch: (command: EditCommand) => void;
};

const tr = (locale: "es" | "en", key: string, vars?: Record<string, string | number>) =>
  translate(`atsUi.${key}`, vars, locale);

export function ConfirmAction({
  open,
  onOpenChange,
  title,
  description,
  action,
  cancel,
  onConfirm,
  destructive,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  action: string;
  cancel: string;
  onConfirm: () => void;
  destructive?: boolean;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{cancel}</AlertDialogCancel>
          <AlertDialogAction
            className={
              destructive
                ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                : undefined
            }
            onClick={onConfirm}
          >
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Compact select: the label is only for screen readers (rows are read as a whole). */
function RowChoice({
  label,
  value,
  choices,
  onChange,
  placeholder,
  disabled,
  describedBy,
  className,
}: {
  label: string;
  value: string;
  choices: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  describedBy?: string;
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger
        aria-label={label}
        aria-describedby={describedBy}
        className={`w-full min-w-0 [&>span]:truncate ${className ?? ""}`}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {choices.map((choice) => (
          <SelectItem key={choice.value} value={choice.value}>
            {choice.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const roleChoices = (labels: Labels) => [
  { value: "recruiter", label: labels.roles.recruiter },
  { value: "hiring_manager", label: labels.roles.hiring_manager },
];
const accessChoices = (labels: Labels) => [
  { value: "view", label: labels.accessOptions.view },
  { value: "edit", label: labels.accessOptions.edit },
];

const TEAM_GRID =
  "grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(10rem,1fr)_16rem_8rem_2.5rem] sm:items-center sm:gap-3";

function TeamRow({
  member,
  labels,
  locale,
  disabled,
  onSave,
  onRemove,
}: {
  member: TeamMember;
  labels: Labels;
  locale: "es" | "en";
  disabled: boolean;
  onSave: (role: TeamRole, access: TeamAccess) => void;
  onRemove?: () => void;
}) {
  const blockedId = useId();
  const [confirm, setConfirm] = useState(false);
  const blocked = !onRemove || member.canChangeAccess === false;
  return (
    <fieldset disabled={disabled} className={`${TEAM_GRID} py-3`}>
      <legend className="sr-only">{member.label}</legend>
      {blocked && (
        <span id={blockedId} className="sr-only">
          {labels.removeSelfBlocked}
        </span>
      )}
      <p className="flex min-w-0 items-center gap-2 text-sm font-medium">
        <InitialsAvatar name={member.label} size="sm" />
        <span className="truncate" title={member.label}>
          {member.label}
        </span>
        {member.isSelf && (
          <span className="shrink-0 font-normal text-muted-foreground">({labels.you})</span>
        )}
      </p>
      <div className="row-span-1 flex justify-end sm:order-last">
        {onRemove ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={tr(locale, "editor.memberActions", { name: member.label })}
              >
                <Ellipsis aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                className="text-red-700 focus:text-red-800"
                onSelect={() => setConfirm(true)}
              >
                <UserMinus aria-hidden="true" />
                {tr(locale, "editor.removeFromTeam")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-disabled="true"
                  aria-label={tr(locale, "editor.memberActions", { name: member.label })}
                  aria-describedby={blockedId}
                  className="cursor-not-allowed opacity-50"
                  onClick={(event) => event.preventDefault()}
                >
                  <Ellipsis aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent className="max-w-64">{labels.removeSelfBlocked}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
      </div>
      <div className="col-span-2 grid grid-cols-2 gap-2 sm:contents">
        <RowChoice
          label={`${labels.role} — ${member.label}`}
          value={member.role}
          choices={roleChoices(labels)}
          onChange={(value) => {
            if ((value === "recruiter" || value === "hiring_manager") && value !== member.role)
              onSave(value, member.access);
          }}
        />
        <RowChoice
          label={`${labels.access} — ${member.label}`}
          value={member.access}
          disabled={member.canChangeAccess === false}
          describedBy={member.canChangeAccess === false ? blockedId : undefined}
          choices={accessChoices(labels)}
          onChange={(value) => {
            if ((value === "view" || value === "edit") && value !== member.access)
              onSave(member.role, value);
          }}
        />
      </div>
      {onRemove && (
        <ConfirmAction
          open={confirm}
          onOpenChange={setConfirm}
          title={labels.removeQuestion}
          description={`${member.label}. ${labels.removeDescription}`}
          action={labels.removeTeam}
          cancel={labels.cancel}
          onConfirm={onRemove}
          destructive
        />
      )}
    </fieldset>
  );
}

function AddTeamMember({
  members,
  labels,
  disabled,
  onSave,
}: {
  members: readonly { userId: string; label: string }[];
  labels: Labels;
  disabled: boolean;
  onSave: (userId: string, role: TeamRole, access: TeamAccess) => void;
}) {
  const [user, setUser] = useState("");
  const [role, setRole] = useState<TeamRole>("recruiter");
  const [access, setAccess] = useState<TeamAccess>("view");
  return (
    <fieldset
      disabled={disabled}
      className="grid gap-2 rounded-xl bg-muted/40 p-3 sm:grid-cols-[minmax(10rem,1fr)_13rem_8rem_auto] sm:items-center sm:gap-3"
    >
      <legend className="sr-only">{labels.addTeamTitle}</legend>
      <RowChoice
        label={labels.teamMember}
        value={user}
        placeholder={labels.chooseMember}
        choices={members.map(({ userId, label }) => ({ value: userId, label }))}
        onChange={setUser}
      />
      <div className="grid grid-cols-2 gap-2 sm:contents">
        <RowChoice
          label={labels.role}
          value={role}
          choices={roleChoices(labels)}
          onChange={(value) => {
            if (value === "recruiter" || value === "hiring_manager") setRole(value);
          }}
        />
        <RowChoice
          label={labels.access}
          value={access}
          choices={accessChoices(labels)}
          onChange={(value) => {
            if (value === "view" || value === "edit") setAccess(value);
          }}
        />
      </div>
      <Button
        type="button"
        variant="outline"
        disabled={!user}
        onClick={() => {
          onSave(user, role, access);
          setUser("");
        }}
      >
        <UserPlus aria-hidden="true" />
        {labels.addTeam}
      </Button>
    </fieldset>
  );
}

/** Team tab: every change is saved at once (one command per change). */
export function JobTeamSection({
  locale,
  snapshot,
  editable,
  blocked,
  dispatch,
  members,
  canManageMembers = false,
}: SectionProps & {
  members?: readonly { userId: string; label: string }[];
  /** Owners and admins: they give the Selección permission in Administración. */
  canManageMembers?: boolean;
}) {
  const labels = locale === "es" ? es : en;
  if (!snapshot)
    return <p className="text-sm text-muted-foreground">{tr(locale, "editor.noTeamYet")}</p>;
  const assigned = new Set(snapshot.team.map(({ userId }) => userId));
  const available = members?.filter(({ userId }) => !assigned.has(userId)) ?? [];
  return (
    <Card className="space-y-4 p-5">
      <p className="text-sm text-muted-foreground">{labels.teamHint}</p>
      {editable ? (
        <>
          <div
            aria-hidden="true"
            className={`${TEAM_GRID} hidden border-b pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground sm:grid`}
          >
            <span>{labels.teamMember}</span>
            <span>{labels.role}</span>
            <span>{labels.access}</span>
            <span />
          </div>
          <ul className="divide-y">
            {snapshot.team.map((member) => (
              <li key={member.userId}>
                <TeamRow
                  member={member}
                  labels={labels}
                  locale={locale}
                  disabled={blocked}
                  onSave={(role, access) =>
                    dispatch({ type: "setTeam", userId: member.userId, role, access })
                  }
                  onRemove={
                    member.canRemove
                      ? () => dispatch({ type: "removeTeam", userId: member.userId })
                      : undefined
                  }
                />
              </li>
            ))}
          </ul>
          {available.length > 0 ? (
            <AddTeamMember
              members={available}
              labels={labels}
              disabled={blocked}
              onSave={(userId, role, access) => dispatch({ type: "setTeam", userId, role, access })}
            />
          ) : (
            members && (
              // Only members with the Selección permission are eligible (given by hand, in no
              // preset): say why there is nobody to add and where that is changed.
              <div
                role="status"
                className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed p-3 text-sm text-muted-foreground"
              >
                <p className="min-w-0 flex-1">
                  {labels.noTeamCandidates}{" "}
                  {canManageMembers ? labels.noTeamCandidatesAdmin : labels.noTeamCandidatesMember}
                </p>
                {canManageMembers && (
                  <Button asChild size="sm" variant="outline">
                    <Link to="/dashboard/admin">{labels.goToPermissions}</Link>
                  </Button>
                )}
              </div>
            )
          )}
        </>
      ) : (
        <ul className="divide-y">
          {snapshot.team.map((member) => (
            <li key={member.userId} className="flex items-center gap-2 py-2 text-sm">
              <InitialsAvatar name={member.label} size="sm" />
              <span className="font-medium">{member.label}</span>
              <span className="text-muted-foreground">
                · {labels.roles[member.role]} · {labels.accessOptions[member.access]}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function StageRow({
  stage,
  locale,
  disabled,
  earlier,
  later,
  types = [],
  onDelete,
  onSave,
}: {
  stage?: Stage;
  locale: "es" | "en";
  disabled: boolean;
  earlier?: () => void;
  later?: () => void;
  /** Types offered for a new stage (ATS-09: no second Contratada or Descartada). */
  types?: readonly Stage["type"][];
  /** Set when the stage can be deleted (asks for confirmation first). */
  onDelete?: () => void;
  onSave: (name: string, type: Stage["type"]) => void;
}) {
  const labels = locale === "es" ? es : en;
  const [name, setName] = useState(stage?.name ?? "");
  const [type, setType] = useState<Stage["type"]>(stage?.type ?? "screening");
  const valid = name.trim().length > 0;
  const dirty = name.trim() !== (stage?.name ?? "");
  return (
    <fieldset
      disabled={disabled}
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-3 sm:grid-cols-[minmax(10rem,1fr)_11rem_auto] sm:gap-3"
    >
      <legend className="sr-only">{stage?.name ?? labels.addStage}</legend>
      <Input
        aria-label={stage ? `${labels.stageName} — ${stage.name}` : labels.stageName}
        value={name}
        maxLength={120}
        placeholder={stage ? undefined : labels.stageName}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (valid && dirty) onSave(name.trim(), type);
        }}
      />
      <div className="flex items-center justify-end gap-1 sm:order-last">
        {(!stage || dirty) && (
          <Button
            type="button"
            variant={stage ? "default" : "outline"}
            size="sm"
            disabled={!valid || !dirty}
            onClick={() => onSave(name.trim(), type)}
          >
            {stage ? labels.saveStage : <Plus aria-hidden="true" />}
            {!stage && labels.addStage}
          </Button>
        )}
        {stage && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={tr(locale, "editor.stageActions", { name: stage.name })}
              >
                <Ellipsis aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem disabled={!earlier} onSelect={() => earlier?.()}>
                <ArrowUp aria-hidden="true" />
                {tr(locale, "editor.moveUp")}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!later} onSelect={() => later?.()}>
                <ArrowDown aria-hidden="true" />
                {tr(locale, "editor.moveDown")}
              </DropdownMenuItem>
              {onDelete && (
                <DropdownMenuItem
                  className="text-red-700 focus:text-red-800"
                  onSelect={() => onDelete()}
                >
                  <Trash2 aria-hidden="true" />
                  {tr(locale, "editor.deleteStage")}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <div className="col-span-2 sm:col-span-1">
        {stage ? (
          <ToneBadge
            tone={
              stage.type === "rejected" ? "danger" : stage.type === "hired" ? "success" : "info"
            }
          >
            {tr(locale, `stages.${stage.type}`)}
          </ToneBadge>
        ) : (
          <RowChoice
            label={labels.stageType}
            value={type}
            choices={types.map((value) => ({
              value,
              label: tr(locale, `stages.${value}`),
            }))}
            onChange={(value) => {
              const selected = types.find((entry) => entry === value);
              if (selected) setType(selected);
            }}
          />
        )}
      </div>
    </fieldset>
  );
}

/** Stages tab: names, order, new stages and deleting unused ones, saved at once. */
export function JobStagesSection({ locale, snapshot, editable, blocked, dispatch }: SectionProps) {
  const labels = locale === "es" ? es : en;
  const [deleting, setDeleting] = useState<Stage>();
  if (!snapshot)
    return <p className="text-sm text-muted-foreground">{tr(locale, "editor.noStagesYet")}</p>;
  const closed = snapshot.job.status === "closed" || snapshot.job.status === "archived";
  const stages = [...snapshot.job.stages].sort((a, b) => a.position - b.position);
  const move = (index: number, offset: number) => {
    const stageIds = stages.map(({ id }) => id);
    const destination = index + offset;
    [stageIds[index], stageIds[destination]] = [stageIds[destination], stageIds[index]];
    dispatch({ type: "reorderStages", stageIds });
  };
  const canEdit = editable && !closed;
  const types = newStageTypes(stages);
  return (
    <Card className="space-y-3 p-5">
      {canEdit && <p className="text-sm text-muted-foreground">{labels.stageTypeFixed}</p>}
      <ol className="divide-y">
        {stages.map((stage, index) => (
          <li key={stage.id}>
            {canEdit ? (
              <StageRow
                key={stage.name}
                stage={stage}
                locale={locale}
                disabled={blocked}
                earlier={index > 0 ? () => move(index, -1) : undefined}
                later={index < stages.length - 1 ? () => move(index, 1) : undefined}
                onDelete={stageDeletable(stage, stages) ? () => setDeleting(stage) : undefined}
                onSave={(name, stageType) =>
                  dispatch({ type: "saveStage", stageId: stage.id, name, stageType })
                }
              />
            ) : (
              <div className="flex items-center justify-between gap-2 py-2 text-sm">
                {stage.name}
                <ToneBadge tone="neutral">{tr(locale, `stages.${stage.type}`)}</ToneBadge>
              </div>
            )}
          </li>
        ))}
      </ol>
      {canEdit && (
        <div className="rounded-xl bg-muted/40 px-3">
          <StageRow
            key={stages.length}
            locale={locale}
            disabled={blocked}
            types={types}
            onSave={(name, stageType) => dispatch({ type: "saveStage", name, stageType })}
          />
        </div>
      )}
      {canEdit && (
        <p className="text-xs text-muted-foreground">{tr(locale, "editor.stageNewHint")}</p>
      )}
      <ConfirmAction
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(undefined)}
        title={tr(locale, "editor.deleteStageTitle", { name: deleting?.name ?? "" })}
        description={tr(locale, "editor.deleteStageDescription")}
        action={tr(locale, "editor.deleteStage")}
        cancel={labels.cancel}
        destructive
        onConfirm={() => {
          if (deleting) dispatch({ type: "deleteStage", stageId: deleting.id });
          setDeleting(undefined);
        }}
      />
    </Card>
  );
}

const NO_LOCATION = "__none__";

/** Select of the Datos tab with an optional "none" entry and a value missing from the list. */
function OptionField(props: {
  id: string;
  label: string;
  /** Offers clearing the field when set. */
  noneLabel?: string;
  unknownLabel: string;
  value: string;
  options?: readonly JobLocationOption[];
  disabled: boolean;
  hint: string;
  failed?: string;
  retryLabel?: string;
  onRetry?: () => void;
  onChange: (value: string) => void;
}) {
  const hintId = `${props.id}-hint`;
  return (
    <div className="grid max-w-md gap-1.5">
      <Label id={`${props.id}-label`}>{props.label}</Label>
      <Select
        value={props.value || NO_LOCATION}
        onValueChange={(next) => props.onChange(next === NO_LOCATION ? "" : next)}
        disabled={props.disabled}
      >
        <SelectTrigger
          id={props.id}
          aria-label={props.label}
          aria-describedby={hintId}
          className="w-full min-w-0 [&>span]:truncate"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {props.noneLabel !== undefined ? (
            <SelectItem value={NO_LOCATION}>{props.noneLabel}</SelectItem>
          ) : (
            !props.value && <SelectItem value={NO_LOCATION}>{props.unknownLabel}</SelectItem>
          )}
          {props.value && !props.options?.some((option) => option.id === props.value) && (
            <SelectItem value={props.value}>{props.unknownLabel}</SelectItem>
          )}
          {props.options?.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {props.failed && props.onRetry ? (
        <div id={hintId} role="alert" className="text-xs text-destructive">
          {props.failed}{" "}
          <Button
            type="button"
            variant="link"
            className="h-auto p-0 text-xs"
            onClick={props.onRetry}
          >
            {props.retryLabel}
          </Button>
        </div>
      ) : (
        <p id={hintId} className="text-xs text-muted-foreground">
          {props.hint}
        </p>
      )}
    </div>
  );
}

/** Data tab: the only form with explicit save ("Guardar cambios" bar). */
export function JobDataSection({
  locale,
  value,
  snapshot,
  editable,
  dirty,
  pending,
  blocked,
  error,
  conflict,
  locations,
  onRetryLocations,
  departments,
  onRetryDepartments,
  owners,
  onChange,
  onSave,
  onReviewConflict,
}: {
  locale: "es" | "en";
  value: JobEditorValue;
  snapshot?: JobSnapshot;
  editable: boolean;
  dirty: boolean;
  pending?: boolean;
  blocked: boolean;
  error?: string;
  conflict?: JobSnapshot;
  /** Company locations; undefined while loading. */
  locations?: readonly JobLocationOption[];
  /** Set when loading the locations failed: shows the error and a retry. */
  onRetryLocations?: () => void;
  /** Company areas; undefined while loading. */
  departments?: readonly JobLocationOption[];
  onRetryDepartments?: () => void;
  /** Who can be the hiring owner (team members, plus the current owner). */
  owners?: readonly JobLocationOption[];
  onChange: (value: JobEditorValue) => void;
  onSave: (fields: JobFields) => void;
  onReviewConflict?: (snapshot: JobSnapshot) => void;
}) {
  const labels = locale === "es" ? es : en;
  const prefix = useId();
  const feedbackRef = useRef<HTMLDivElement>(null);
  const [submitted, setSubmitted] = useState(false);
  const closed = snapshot?.job.status === "closed" || snapshot?.job.status === "archived";
  const capacity = Number(value.capacity);
  const capacityLocked = Boolean(snapshot && snapshot.job.status !== "draft");
  const invalidTitle = !value.title.trim() || value.title.trim().length > 120;
  const invalidCapacity = !/^\d+$/.test(value.capacity) || capacity < 1 || capacity > 2147483647;
  const errors = submitted
    ? [
        invalidTitle && { field: "title", text: labels.invalidTitle },
        invalidCapacity && { field: "capacity", text: labels.invalidCapacity },
      ].filter((entry) => entry !== false)
    : [];

  useEffect(() => {
    if (conflict || error) feedbackRef.current?.focus();
  }, [conflict, error]);

  function save() {
    if (blocked || closed) return;
    if (invalidTitle || invalidCapacity) {
      setSubmitted(true);
      requestAnimationFrame(() => feedbackRef.current?.focus());
      return;
    }
    setSubmitted(false);
    onSave({
      title: value.title.trim(),
      description: value.description.trim() || null,
      capacity,
      locationId: value.locationId || null,
      departmentId: value.departmentId || null,
      ...(snapshot ? { ownerUserId: value.ownerUserId || null } : {}),
    });
  }

  return (
    <form
      noValidate
      aria-busy={pending}
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      {(conflict || error || errors.length > 0) && (
        <div
          ref={feedbackRef}
          tabIndex={-1}
          className="space-y-2 rounded-xl border border-destructive bg-card p-4 text-sm"
          role="alert"
        >
          {error && <p>{error}</p>}
          {errors.length > 0 && (
            <ul className="list-disc pl-5">
              {errors.map(({ field, text }) => (
                <li key={field}>
                  <a className="underline" href={`#${prefix}-${field}`}>
                    {text}
                  </a>
                </li>
              ))}
            </ul>
          )}
          {conflict && (
            <>
              <p>{labels.conflict}</p>
              <details>
                <summary>{labels.latest}</summary>
                <dl className="mt-2 grid gap-2">
                  <div>
                    <dt className="text-muted-foreground">{labels.title}</dt>
                    <dd>{conflict.job.title}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{labels.description}</dt>
                    <dd>{conflict.job.description || labels.unknown}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{labels.capacity}</dt>
                    <dd>{conflict.job.capacity}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{labels.location}</dt>
                    <dd>
                      {locations?.find((option) => option.id === conflict.job.locationId)?.label ??
                        labels.locationNone}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{labels.department}</dt>
                    <dd>
                      {conflict.job.departmentId
                        ? (departments?.find((option) => option.id === conflict.job.departmentId)
                            ?.label ?? labels.unknown)
                        : labels.departmentNone}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{labels.owner}</dt>
                    <dd>{conflict.ownerName ?? labels.unknown}</dd>
                  </div>
                </dl>
              </details>
              {onReviewConflict && editable && (
                <Button type="button" variant="outline" onClick={() => onReviewConflict(conflict)}>
                  {labels.review}
                </Button>
              )}
            </>
          )}
        </div>
      )}
      <Card className="p-5">
        <fieldset disabled={blocked || closed || !editable} className="grid gap-4">
          <legend className="sr-only">{labels.data}</legend>
          <div className="grid gap-1.5">
            <Label htmlFor={`${prefix}-title`} required>
              {labels.title}
            </Label>
            <Input
              id={`${prefix}-title`}
              required
              maxLength={120}
              value={value.title}
              aria-invalid={submitted && Boolean(invalidTitle)}
              onChange={(event) => onChange({ ...value, title: event.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${prefix}-description`}>{labels.description}</Label>
            <Textarea
              id={`${prefix}-description`}
              rows={5}
              value={value.description}
              onChange={(event) => onChange({ ...value, description: event.target.value })}
            />
          </div>
          <div className="grid max-w-md gap-1.5">
            <Label htmlFor={`${prefix}-capacity`} required>
              {labels.capacity}
            </Label>
            <Input
              id={`${prefix}-capacity`}
              className="max-w-32"
              required
              inputMode="numeric"
              value={value.capacity}
              disabled={blocked || capacityLocked}
              aria-describedby={`${prefix}-capacity-hint`}
              aria-invalid={submitted && invalidCapacity}
              onChange={(event) => onChange({ ...value, capacity: event.target.value })}
            />
            <p id={`${prefix}-capacity-hint`} className="text-xs text-muted-foreground">
              {capacityLocked && snapshot && snapshot.job.status !== "draft"
                ? labels.capacityLocked.replace(
                    "{status}",
                    labels.statusLabels[snapshot.job.status],
                  )
                : labels.capacityHint}
            </p>
          </div>
          <div className="grid max-w-md gap-1.5">
            <Label id={`${prefix}-location-label`}>{labels.location}</Label>
            <Select
              value={value.locationId || NO_LOCATION}
              onValueChange={(next) =>
                onChange({ ...value, locationId: next === NO_LOCATION ? "" : next })
              }
              disabled={blocked || closed || !editable || !locations}
            >
              <SelectTrigger
                id={`${prefix}-location`}
                aria-label={labels.location}
                aria-describedby={`${prefix}-location-hint`}
                className="w-full min-w-0 [&>span]:truncate"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_LOCATION}>{labels.locationNone}</SelectItem>
                {/* A location deleted meanwhile still shows as selected until saved. */}
                {value.locationId &&
                  !locations?.some((option) => option.id === value.locationId) && (
                    <SelectItem value={value.locationId}>{labels.unknown}</SelectItem>
                  )}
                {locations?.map((option) => (
                  <SelectItem key={option.id} value={option.id}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {onRetryLocations ? (
              <div id={`${prefix}-location-hint`} role="alert" className="text-xs text-destructive">
                {labels.locationFailed}{" "}
                <Button
                  type="button"
                  variant="link"
                  className="h-auto p-0 text-xs"
                  onClick={onRetryLocations}
                >
                  {labels.retry}
                </Button>
              </div>
            ) : (
              <p id={`${prefix}-location-hint`} className="text-xs text-muted-foreground">
                {locations && locations.length === 0 ? labels.locationEmpty : labels.locationHint}
              </p>
            )}
          </div>
          <OptionField
            id={`${prefix}-department`}
            label={labels.department}
            noneLabel={labels.departmentNone}
            unknownLabel={labels.unknown}
            value={value.departmentId}
            options={departments}
            disabled={blocked || closed || !editable || !departments}
            hint={
              departments && departments.length === 0
                ? labels.departmentEmpty
                : labels.departmentHint
            }
            failed={onRetryDepartments && labels.departmentFailed}
            retryLabel={labels.retry}
            onRetry={onRetryDepartments}
            onChange={(departmentId) => onChange({ ...value, departmentId })}
          />
          {snapshot ? (
            <OptionField
              id={`${prefix}-owner`}
              label={labels.owner}
              unknownLabel={snapshot.ownerName ?? labels.unknown}
              value={value.ownerUserId}
              options={owners}
              disabled={blocked || closed || !editable || !owners}
              hint={labels.ownerHint}
              onChange={(ownerUserId) => onChange({ ...value, ownerUserId })}
            />
          ) : (
            <p className="text-xs text-muted-foreground">{labels.ownerOnCreate}</p>
          )}
          {!snapshot && (
            <p className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
              {tr(locale, "editor.circuitHint")}
            </p>
          )}
        </fieldset>
      </Card>
      {editable && !closed && (
        <SaveBar
          dirty={dirty || !snapshot}
          pending={pending}
          disabled={blocked}
          label={snapshot ? tr(locale, "common.saveChanges") : tr(locale, "editor.create")}
          hint={snapshot && dirty ? tr(locale, "common.unsaved") : undefined}
        />
      )}
    </form>
  );
}
