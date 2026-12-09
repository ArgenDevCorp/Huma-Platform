import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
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

function Choice({
  label,
  value,
  choices,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  choices: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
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
  return (
    <fieldset
      disabled={disabled}
      className="grid gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
    >
      <legend className="sr-only">{stage?.name ?? labels.addStage}</legend>
      <div className="grid gap-1.5">
        <Label htmlFor={id}>{labels.stageName}</Label>
        <Input
          id={id}
          value={name}
          maxLength={120}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (valid && name.trim() !== stage?.name) onSave(name.trim(), type);
          }}
        />
      </div>
      {stage ? (
        <p className="py-2 text-sm text-muted-foreground">{labels.stageTypes[stage.type]}</p>
      ) : (
        <Choice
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
      <div className="flex flex-wrap gap-1">
        {stage && (
          <>
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label={`${labels.up} — ${stage.name}`}
              disabled={!earlier}
              onClick={earlier}
            >
              <ArrowUp aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label={`${labels.down} — ${stage.name}`}
              disabled={!later}
              onClick={later}
            >
              <ArrowDown aria-hidden="true" />
            </Button>
          </>
        )}
        <Button
          type="button"
          variant="outline"
          disabled={!valid || name.trim() === stage?.name}
          onClick={() => onSave(name.trim(), type)}
        >
          {stage ? labels.saveStage : labels.addStage}
        </Button>
      </div>
    </fieldset>
  );
}

function TeamEditor({
  member,
  members,
  labels,
  disabled,
  onSave,
  onRemove,
}: {
  member?: TeamMember;
  members?: JobEditorProps["members"];
  labels: Labels;
  disabled: boolean;
  onSave: (userId: string, role: TeamRole, access: TeamAccess) => void;
  onRemove?: () => void;
}) {
  const [user, setUser] = useState(member?.userId ?? "");
  const [role, setRole] = useState<TeamRole>(member?.role ?? "recruiter");
  const [access, setAccess] = useState<TeamAccess>(member?.access ?? "view");
  return (
    <fieldset
      disabled={disabled}
      className="grid gap-3 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.65fr)_auto] md:items-end"
    >
      <legend className="sr-only">{member?.label ?? labels.teamMember}</legend>
      {member ? (
        <p className="py-2 text-sm font-medium">{member.label}</p>
      ) : (
        <Choice
          label={labels.teamMember}
          value={user}
          placeholder={labels.chooseMember}
          choices={(members ?? []).map(({ userId, label }) => ({
            value: userId,
            label,
          }))}
          onChange={setUser}
        />
      )}
      <Choice
        label={labels.role}
        value={role}
        choices={[
          { value: "recruiter", label: labels.roles.recruiter },
          { value: "hiring_manager", label: labels.roles.hiring_manager },
        ]}
        onChange={(value) => {
          if (value === "recruiter" || value === "hiring_manager") setRole(value);
        }}
      />
      <Choice
        label={labels.access}
        value={access}
        choices={[
          { value: "view", label: labels.accessOptions.view },
          { value: "edit", label: labels.accessOptions.edit },
        ]}
        onChange={(value) => {
          if (value === "view" || value === "edit") setAccess(value);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={!user || (role === member?.role && access === member.access)}
          onClick={() => onSave(user, role, access)}
        >
          {labels.saveTeam}
        </Button>
        {onRemove && (
          <ConfirmAction
            trigger={
              <Button type="button" variant="ghost">
                {labels.removeTeam}
              </Button>
            }
            title={labels.removeQuestion}
            description={labels.removeDescription}
            action={labels.removeTeam}
            cancel={labels.cancel}
            onConfirm={onRemove}
          />
        )}
      </div>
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
          <div className="grid max-w-44 gap-1.5">
            <Label htmlFor={`${prefix}-capacity`}>{labels.capacity}</Label>
            <Input
              id={`${prefix}-capacity`}
              required
              inputMode="numeric"
              value={value.capacity}
              disabled={blocked || Boolean(snapshot && snapshot.job.status !== "draft")}
              aria-invalid={submitted && invalidCapacity}
              onChange={(event) => onChange({ ...value, capacity: event.target.value })}
            />
          </div>
          {snapshot ? (
            <>
              {snapshot.ownerName && (
                <p className="text-sm">
                  {labels.owner} · {snapshot.ownerName}
                </p>
              )}
              <ul className="divide-y">
                {snapshot.team.map((member) => (
                  <li key={member.userId}>
                    {canManageTeam && editable ? (
                      <TeamEditor
                        key={`${member.role}-${member.access}`}
                        member={member}
                        labels={labels}
                        disabled={blocked}
                        onSave={(userId, role, access) =>
                          dispatch({ type: "setTeam", userId, role, access })
                        }
                        onRemove={
                          member.canRemove
                            ? () =>
                                dispatch({
                                  type: "removeTeam",
                                  userId: member.userId,
                                })
                            : undefined
                        }
                      />
                    ) : (
                      <p className="py-2 text-sm">
                        {member.label} · {labels.roles[member.role]} ·{" "}
                        {labels.accessOptions[member.access]}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
              {canManageTeam && editable && Boolean(availableMembers?.length) && (
                <TeamEditor
                  members={availableMembers}
                  labels={labels}
                  disabled={blocked}
                  onSave={(userId, role, access) =>
                    dispatch({ type: "setTeam", userId, role, access })
                  }
                />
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
