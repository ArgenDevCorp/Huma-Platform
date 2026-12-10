import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, UserMinus, UserPlus } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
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
import { STAGE_TYPES, type RecruitingJobDetail } from "@/lib/recruiting/contracts";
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
type JobSnapshot = {
  job: RecruitingJobDetail;
  version: number;
  ownerName?: string;
  team: readonly TeamMember[];
};

export type JobEditorValue = {
  title: string;
  description: string;
  capacity: string;
  appliedStageName: string;
};

type JobFields = {
  title: string;
  description: string | null;
  capacity: number;
};
type EditCommand =
  | { type: "update"; fields: JobFields }
  | { type: "open" }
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
  | { type: "create"; fields: JobFields & { appliedStageName: string } }
  | (EditCommand & { jobId: string; expectedVersion: number });

export type JobEditorProps = {
  locale: "es" | "en";
  value: JobEditorValue;
  snapshot?: JobSnapshot;
  conflict?: JobSnapshot;
  members?: readonly { userId: string; label: string }[];
  editable: boolean;
  canManageTeam?: boolean;
  canOpen?: boolean;
  dirty: boolean;
  pending?: boolean;
  saved?: boolean;
  error?: string;
  onChange: (value: JobEditorValue) => void;
  onCommand: (command: JobEditorCommand) => void;
  // Adopt the current version only after the user explicitly reviews it.
  // Keep local form input and send the next command only after another gesture.
  onReviewConflict?: (snapshot: JobSnapshot) => void;
  onBack: () => void;
};

function ConfirmAction({
  trigger,
  title,
  description,
  action,
  cancel,
  onConfirm,
}: {
  trigger: ReactNode;
  title: string;
  description: string;
  action: string;
  cancel: string;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{cancel}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>{action}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const TEAM_GRID =
  "grid gap-3 md:grid-cols-[minmax(10rem,1fr)_15rem_9rem_7.5rem] md:items-center md:gap-4 md:px-3";
const STAGE_GRID =
  "grid gap-3 md:grid-cols-[minmax(10rem,1fr)_12rem_11rem] md:items-center md:gap-4";

/** Select with a label that is visible on mobile and read by screen readers on desktop. */
function GridChoice({
  label,
  value,
  choices,
  onChange,
  placeholder,
  disabled,
  describedBy,
}: {
  label: string;
  value: string;
  choices: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  /** Id of a text that explains why the select is disabled. */
  describedBy?: string;
}) {
  const id = useId();
  return (
    <div className="grid min-w-0 gap-1.5">
      <Label htmlFor={id} className="md:sr-only">
        {label}
      </Label>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger
          id={id}
          aria-describedby={describedBy}
          className="w-full min-w-0 [&>span]:truncate"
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
    </div>
  );
}

function StageEditor({
  stage,
  labels,
  disabled,
  earlier,
  later,
  onSave,
}: {
  stage?: Stage;
  labels: Labels;
  disabled: boolean;
  earlier?: () => void;
  later?: () => void;
  onSave: (name: string, type: Stage["type"]) => void;
}) {
  const [name, setName] = useState(stage?.name ?? "");
  const [type, setType] = useState<Stage["type"]>(stage?.type ?? "screening");
  const id = useId();
  const valid = name.trim().length > 0;
  const dirty = name.trim() !== (stage?.name ?? "");
  return (
    <fieldset disabled={disabled} className={`${STAGE_GRID} py-3`}>
      <legend className="sr-only">{stage?.name ?? labels.addStage}</legend>
      <div className="grid min-w-0 gap-1.5">
        <Label htmlFor={id} className="md:sr-only">
          {labels.stageName}
        </Label>
        <Input
          id={id}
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
      </div>
      {stage ? (
        <p className="text-sm text-muted-foreground">
          <span className="md:sr-only">{labels.stageType}: </span>
          {labels.stageTypes[stage.type]}
        </p>
      ) : (
        <GridChoice
          label={labels.stageType}
          value={type}
          choices={STAGE_TYPES.filter((entry) => entry !== "applied").map((value) => ({
            value,
            label: labels.stageTypes[value],
          }))}
          onChange={(value) => {
            const selected = STAGE_TYPES.find((entry) => entry === value);
            if (selected) setType(selected);
          }}
        />
      )}
      <div className="flex items-center gap-1 md:justify-end">
        {stage && (
          <>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={`${labels.up} — ${stage.name}`}
              disabled={!earlier}
              onClick={earlier}
            >
              <ArrowUp aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={`${labels.down} — ${stage.name}`}
              disabled={!later}
              onClick={later}
            >
              <ArrowDown aria-hidden="true" />
            </Button>
          </>
        )}
        {(!stage || dirty) && (
          <Button
            type="button"
            variant={stage ? "default" : "outline"}
            size="sm"
            disabled={!valid || !dirty}
            onClick={() => onSave(name.trim(), type)}
          >
            {stage ? labels.saveStage : labels.addStage}
          </Button>
        )}
      </div>
    </fieldset>
  );
}

function RemoveMemberButton({
  member,
  labels,
  onRemove,
  blockedId,
}: {
  member: TeamMember;
  labels: Labels;
  onRemove?: () => void;
  /** Id of the text that explains why the member cannot be removed. */
  blockedId?: string;
}) {
  const name = `${labels.removeTeam} — ${member.label}`;
  if (!onRemove) {
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            {/* aria-disabled instead of disabled: it stays focusable, so the reason is reachable. */}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-disabled="true"
              aria-label={name}
              aria-describedby={blockedId}
              className="cursor-not-allowed opacity-50"
              onClick={(event) => event.preventDefault()}
            >
              <UserMinus aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent className="max-w-64">{labels.removeSelfBlocked}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }
  return (
    <ConfirmAction
      trigger={
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={name}
          className="text-muted-foreground hover:text-destructive"
        >
          <UserMinus aria-hidden="true" />
        </Button>
      }
      title={labels.removeQuestion}
      description={`${member.label}. ${labels.removeDescription}`}
      action={labels.removeTeam}
      cancel={labels.cancel}
      onConfirm={onRemove}
    />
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

/** An existing team member: every change is saved at once (one command per change). */
function TeamRow({
  member,
  labels,
  disabled,
  onSave,
  onRemove,
}: {
  member: TeamMember;
  labels: Labels;
  disabled: boolean;
  onSave: (role: TeamRole, access: TeamAccess) => void;
  onRemove?: () => void;
}) {
  const blockedId = useId();
  const blocked = !onRemove || member.canChangeAccess === false;
  return (
    <fieldset disabled={disabled} className={`${TEAM_GRID} py-3`}>
      {blocked && (
        <span id={blockedId} className="sr-only">
          {labels.removeSelfBlocked}
        </span>
      )}
      <legend className="sr-only">{member.label}</legend>
      <p className="min-w-0 truncate text-sm font-medium" title={member.label}>
        {member.label}
        {member.isSelf && (
          <span className="ml-1.5 font-normal text-muted-foreground">({labels.you})</span>
        )}
      </p>
      <GridChoice
        label={labels.role}
        value={member.role}
        choices={roleChoices(labels)}
        onChange={(value) => {
          if ((value === "recruiter" || value === "hiring_manager") && value !== member.role)
            onSave(value, member.access);
        }}
      />
      <GridChoice
        label={labels.access}
        value={member.access}
        disabled={member.canChangeAccess === false}
        describedBy={member.canChangeAccess === false ? blockedId : undefined}
        choices={accessChoices(labels)}
        onChange={(value) => {
          if ((value === "view" || value === "edit") && value !== member.access)
            onSave(member.role, value);
        }}
      />
      <div className="flex md:justify-end">
        <RemoveMemberButton
          member={member}
          labels={labels}
          onRemove={onRemove}
          blockedId={blocked ? blockedId : undefined}
        />
      </div>
    </fieldset>
  );
}

function AddTeamMember({
  members,
  labels,
  disabled,
  onSave,
}: {
  members: NonNullable<JobEditorProps["members"]>;
  labels: Labels;
  disabled: boolean;
  onSave: (userId: string, role: TeamRole, access: TeamAccess) => void;
}) {
  const [user, setUser] = useState("");
  const [role, setRole] = useState<TeamRole>("recruiter");
  const [access, setAccess] = useState<TeamAccess>("view");
  return (
    <fieldset disabled={disabled} className={`${TEAM_GRID} rounded-md bg-muted/30 px-3 py-3`}>
      <legend className="sr-only">{labels.addTeamTitle}</legend>
      <GridChoice
        label={labels.teamMember}
        value={user}
        placeholder={labels.chooseMember}
        choices={members.map(({ userId, label }) => ({ value: userId, label }))}
        onChange={setUser}
      />
      <GridChoice
        label={labels.role}
        value={role}
        choices={roleChoices(labels)}
        onChange={(value) => {
          if (value === "recruiter" || value === "hiring_manager") setRole(value);
        }}
      />
      <GridChoice
        label={labels.access}
        value={access}
        choices={accessChoices(labels)}
        onChange={(value) => {
          if (value === "view" || value === "edit") setAccess(value);
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="md:justify-self-end"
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

export function JobEditor({
  locale,
  value,
  snapshot,
  conflict,
  members,
  editable,
  canManageTeam,
  canOpen,
  dirty,
  pending,
  saved,
  error,
  onChange,
  onCommand,
  onReviewConflict,
  onBack,
}: JobEditorProps) {
  const labels = locale === "es" ? es : en;
  const prefix = useId();
  const feedbackRef = useRef<HTMLDivElement>(null);
  const [submitted, setSubmitted] = useState(false);
  const blocked = !editable || pending || Boolean(conflict);
  const closed = snapshot?.job.status === "closed" || snapshot?.job.status === "archived";
  const stages = [...(snapshot?.job.stages ?? [])].sort(
    (first, next) => first.position - next.position,
  );
  const assigned = new Set(snapshot?.team.map(({ userId }) => userId));
  const availableMembers = members?.filter(({ userId }) => !assigned.has(userId));
  const capacity = Number(value.capacity);
  const capacityLocked = Boolean(snapshot && snapshot.job.status !== "draft");
  const invalidTitle = !value.title.trim() || value.title.trim().length > 120;
  const invalidCapacity = !/^\d+$/.test(value.capacity) || capacity < 1 || capacity > 2147483647;
  const invalidStage =
    !snapshot && (!value.appliedStageName.trim() || value.appliedStageName.trim().length > 120);
  const errors = submitted
    ? [
        invalidTitle && { field: "title", text: labels.invalidTitle },
        invalidCapacity && { field: "capacity", text: labels.invalidCapacity },
        invalidStage && { field: "stageName", text: labels.invalidStage },
      ].filter((entry) => entry !== false)
    : [];

  useEffect(() => {
    if (conflict || error) feedbackRef.current?.focus();
  }, [conflict, error]);

  function dispatch(command: EditCommand) {
    if (snapshot && !blocked) {
      onCommand({
        ...command,
        jobId: snapshot.job.id,
        expectedVersion: snapshot.version,
      });
    }
  }

  function save() {
    if (blocked || closed) return;
    if (invalidTitle || invalidCapacity || invalidStage) {
      setSubmitted(true);
      requestAnimationFrame(() => feedbackRef.current?.focus());
      return;
    }
    setSubmitted(false);
    const fields = {
      title: value.title.trim(),
      description: value.description.trim() || null,
      capacity,
    };
    if (snapshot) dispatch({ type: "update", fields });
    else
      onCommand({
        type: "create",
        fields: { ...fields, appliedStageName: value.appliedStageName.trim() },
      });
  }

  function move(index: number, offset: number) {
    const stageIds = stages.map(({ id }) => id);
    const destination = index + offset;
    [stageIds[index], stageIds[destination]] = [stageIds[destination], stageIds[index]];
    dispatch({ type: "reorderStages", stageIds });
  }

  return (
    <section aria-labelledby={`${prefix}-heading`} className="mx-auto max-w-4xl space-y-6">
      <header className="space-y-2">
        <h1 id={`${prefix}-heading`} className="text-2xl font-semibold tracking-tight">
          {snapshot ? labels.edit : labels.create}
        </h1>
        {!editable && <p className="text-sm text-muted-foreground">{labels.readOnly}</p>}
      </header>
      {(conflict || error || errors.length > 0) && (
        <div
          ref={feedbackRef}
          tabIndex={-1}
          className="space-y-2 rounded-lg border border-destructive p-4"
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
                <dl className="mt-2 grid gap-2 text-sm">
                  <div>
                    <dt>{labels.title}</dt>
                    <dd>{conflict.job.title}</dd>
                  </div>
                  <div>
                    <dt>{labels.description}</dt>
                    <dd>{conflict.job.description || labels.unknown}</dd>
                  </div>
                  <div>
                    <dt>{labels.capacity}</dt>
                    <dd>{conflict.job.capacity}</dd>
                  </div>
                  <div>
                    <dt>{labels.stages}</dt>
                    <dd>
                      {[...conflict.job.stages]
                        .sort((a, b) => a.position - b.position)
                        .map(({ name }) => name)
                        .join(", ")}
                    </dd>
                  </div>
                  <div>
                    <dt>{labels.team}</dt>
                    <dd>{conflict.team.map(({ label }) => label).join(", ") || labels.unknown}</dd>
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
      <p role="status" className={pending || saved ? "text-sm text-muted-foreground" : "sr-only"}>
        {pending ? labels.pending : saved ? labels.saved : ""}
      </p>
      <form
        noValidate
        aria-busy={pending}
        className="space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <fieldset disabled={blocked || closed} className="grid gap-4 border-t pt-4">
          <legend className="pr-3 font-semibold">{labels.data}</legend>
          <div className="grid gap-1.5">
            <Label htmlFor={`${prefix}-title`}>{labels.title}</Label>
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
              value={value.description}
              onChange={(event) => onChange({ ...value, description: event.target.value })}
            />
          </div>
        </fieldset>
        <fieldset className="grid gap-4 border-t pt-4">
          <legend className="pr-3 font-semibold">{labels.team}</legend>
          <div className="grid max-w-md gap-1.5">
            <Label htmlFor={`${prefix}-capacity`}>{labels.capacity}</Label>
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
          {snapshot ? (
            <>
              {snapshot.ownerName && (
                <p className="text-sm">
                  {labels.owner} · {snapshot.ownerName}
                </p>
              )}
              {canManageTeam && editable ? (
                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">{labels.teamHint}</p>
                  <div
                    aria-hidden="true"
                    className={`${TEAM_GRID} hidden border-b pb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground md:grid`}
                  >
                    <span>{labels.teamMember}</span>
                    <span>{labels.role}</span>
                    <span>{labels.access}</span>
                    <span className="sr-only">{labels.actions}</span>
                  </div>
                  <ul className="divide-y">
                    {snapshot.team.map((member) => (
                      <li key={member.userId}>
                        <TeamRow
                          member={member}
                          labels={labels}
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
                  {Boolean(availableMembers?.length) && (
                    <AddTeamMember
                      members={availableMembers ?? []}
                      labels={labels}
                      disabled={blocked}
                      onSave={(userId, role, access) =>
                        dispatch({ type: "setTeam", userId, role, access })
                      }
                    />
                  )}
                </div>
              ) : (
                <ul className="divide-y">
                  {snapshot.team.map((member) => (
                    <li key={member.userId} className="py-2 text-sm">
                      {member.label} · {labels.roles[member.role]} ·{" "}
                      {labels.accessOptions[member.access]}
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">{labels.newTeam}</p>
          )}
        </fieldset>
        <fieldset className="grid gap-3 border-t pt-4">
          <legend className="pr-3 font-semibold">{labels.stages}</legend>
          {snapshot ? (
            <>
              {editable && !closed && (
                <>
                  <p className="text-xs text-muted-foreground">{labels.stageTypeFixed}</p>
                  <div
                    aria-hidden="true"
                    className={`${STAGE_GRID} hidden border-b pb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground md:grid`}
                  >
                    <span>{labels.stageName}</span>
                    <span>{labels.stageType}</span>
                    <span className="sr-only">{labels.actions}</span>
                  </div>
                </>
              )}
              <ol className="divide-y">
                {stages.map((stage, index) => (
                  <li key={stage.id}>
                    {editable && !closed ? (
                      <StageEditor
                        key={stage.name}
                        stage={stage}
                        labels={labels}
                        disabled={blocked}
                        earlier={index > 0 ? () => move(index, -1) : undefined}
                        later={index < stages.length - 1 ? () => move(index, 1) : undefined}
                        onSave={(name, stageType) =>
                          dispatch({
                            type: "saveStage",
                            stageId: stage.id,
                            name,
                            stageType,
                          })
                        }
                      />
                    ) : (
                      <p className="py-2 text-sm">
                        {stage.name} · {labels.stageTypes[stage.type]}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
              {editable && !closed && (
                <StageEditor
                  key={stages.length}
                  labels={labels}
                  disabled={blocked}
                  onSave={(name, stageType) => dispatch({ type: "saveStage", name, stageType })}
                />
              )}
            </>
          ) : (
            <div className="grid gap-1.5">
              <Label htmlFor={`${prefix}-stageName`}>
                {labels.stageName} · {labels.stageTypes.applied}
              </Label>
              <Input
                id={`${prefix}-stageName`}
                required
                maxLength={120}
                value={value.appliedStageName}
                disabled={blocked}
                aria-invalid={submitted && invalidStage}
                onChange={(event) => onChange({ ...value, appliedStageName: event.target.value })}
              />
            </div>
          )}
        </fieldset>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          {dirty ? (
            <ConfirmAction
              trigger={
                <Button type="button" variant="ghost" disabled={pending}>
                  {labels.back}
                </Button>
              }
              title={labels.discardQuestion}
              description={labels.discardDescription}
              action={labels.discard}
              cancel={labels.cancel}
              onConfirm={onBack}
            />
          ) : (
            <Button type="button" variant="ghost" disabled={pending} onClick={onBack}>
              {labels.back}
            </Button>
          )}
          <div className="flex flex-wrap gap-2">
            {editable && !closed && (
              <Button type="submit" disabled={blocked || Boolean(snapshot && !dirty)}>
                {!snapshot || snapshot.job.status === "draft" ? labels.saveDraft : labels.save}
              </Button>
            )}
            {editable &&
              canOpen &&
              snapshot &&
              ["draft", "paused"].includes(snapshot.job.status) && (
                <ConfirmAction
                  trigger={
                    <Button type="button" variant="outline" disabled={blocked || dirty}>
                      {labels.open}
                    </Button>
                  }
                  title={labels.open}
                  description={labels.confirmOpen}
                  action={labels.open}
                  cancel={labels.cancel}
                  onConfirm={() => dispatch({ type: "open" })}
                />
              )}
          </div>
          {editable && canOpen && snapshot?.job.status === "draft" && dirty && (
            <p className="basis-full text-sm text-muted-foreground">{labels.openingNote}</p>
          )}
        </div>
      </form>
    </section>
  );
}
