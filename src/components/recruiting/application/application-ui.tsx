import { useId, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Ellipsis,
  FilePlus2,
  MoveRight,
  RotateCcw,
  UserPlus,
  XCircle,
} from "lucide-react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ApplicationStatusBadge,
  InitialsAvatar,
  RelativeTime,
  relativeTime,
  StageBadge,
  ToneBadge,
} from "@/components/recruiting/recruiting-ui";
import { daysInStage } from "@/lib/recruiting/calendar-days";
import { translate, type Lang } from "@/lib/i18n";
import type {
  ApplicationHistoryEntry,
  RecruitingApplication,
  RecruitingCandidate,
  RecruitingStage,
} from "@/lib/recruiting/contracts";
import type { RejectionReason } from "@/lib/recruiting/application-schemas";
import { cn } from "@/lib/utils";
import { rejectAvailability } from "@/lib/recruiting/rejection-reasons";
import { atsApplication as spanish } from "@/locales/es/atsApplication";
import { atsApplication as english } from "@/locales/en/atsApplication";

export type Labels = typeof spanish & { lang: Lang };
export const applicationLabels = (lang: "en" | "es"): Labels => ({
  ...(lang === "es" ? spanish : english),
  lang,
});
const tr = (labels: Labels, key: string, vars?: Record<string, string | number>) =>
  translate(`atsUi.${key}`, vars, labels.lang);
export type ApplicationRow = RecruitingApplication & {
  candidate: RecruitingCandidate;
};
export type BoardMode = "list" | "board";
export type AddFields = {
  firstName: string;
  lastName: string;
  email: string;
  source: string;
};
export const emptyAddFields: AddFields = {
  firstName: "",
  lastName: "",
  email: "",
  source: "",
};
type TransitionChoice =
  | { action: "move"; toStageId: string }
  | { action: "reject"; toStageId: string }
  | { action: "reopen"; toStageId?: undefined };
export type Transition =
  | Extract<TransitionChoice, { action: "move" }>
  | (Extract<TransitionChoice, { action: "reject" }> & { reasonCode: string; note?: string })
  | (Extract<TransitionChoice, { action: "reopen" }> & { note: string });

/** Sources offered when adding someone by hand; stored as these codes. */
export const SOURCE_CODES = ["linkedin", "referral", "portal", "direct", "other"] as const;

/** Display label of a stored source: known codes are translated, free text stays as typed. */
export function sourceLabel(labels: Labels, source?: string | null) {
  if (!source) return labels.noValue;
  const key = source.trim().toLowerCase();
  if (key === "careers") return tr(labels, "sources.careers");
  // Public applications with an origin (?source=, closed list): "careers:linkedin".
  const via = /^careers:(linkedin|whatsapp|copy|email|referral|other)$/.exec(key);
  if (via) return tr(labels, "sources.careersVia", { channel: tr(labels, `sources.${via[1]}`) });
  if ((SOURCE_CODES as readonly string[]).includes(key)) return tr(labels, `sources.${key}`);
  return source;
}

/** Label of a rejection reason: the company's own, or the translated built-in one. */
export function reasonLabel(labels: Labels, code: string, reasons?: readonly RejectionReason[]) {
  const custom = reasons?.find((reason) => reason.code === code)?.label;
  if (custom) return custom;
  return (labels.reasons as Record<string, string>)[code] ?? labels.reasons.other;
}
export const candidateName = (row: ApplicationRow) =>
  `${row.candidate.firstName} ${row.candidate.lastName}`;

/** Stages an application can move to (the database only allows neighbouring regular stages). */
export function stageMoves(row: ApplicationRow, stages: readonly RecruitingStage[]) {
  const regular = [...stages]
    .filter(({ type }) => type !== "hired" && type !== "rejected")
    .sort((a, b) => a.position - b.position);
  const index = regular.findIndex(({ id }) => id === row.stageId);
  return {
    next: index >= 0 ? regular[index + 1] : undefined,
    previous: index > 0 ? regular[index - 1] : undefined,
    /** Offer stage, or the last regular stage when the circuit has no offer. */
    readyToHire:
      index >= 0 &&
      (regular[index].type === "offer" ||
        (index === regular.length - 1 && !regular.some(({ type }) => type === "offer"))),
    rejectStage: stages.find(({ type }) => type === "rejected"),
  };
}

export function AddApplicationDialog({
  open,
  onOpenChange,
  fields,
  onFieldsChange,
  onSubmit,
  pending,
  error,
  labels,
  trigger = true,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fields: AddFields;
  onFieldsChange: (fields: AddFields) => void;
  onSubmit: () => void;
  pending: boolean;
  error?: string;
  labels: Labels;
  trigger?: boolean;
}) {
  const prefix = useId();
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next);
      }}
    >
      {trigger && (
        <DialogTrigger asChild>
          <Button>
            <UserPlus aria-hidden="true" />
            {labels.add}
          </Button>
        </DialogTrigger>
      )}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{labels.add}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending) onSubmit();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {(["firstName", "lastName", "email"] as const).map((field) => (
              <div className={cn("grid gap-1.5", field === "email" && "sm:col-span-2")} key={field}>
                <Label
                  htmlFor={`${prefix}-${field}`}
                  required={field === "firstName" || field === "lastName"}
                >
                  {labels[field]}
                </Label>
                <Input
                  id={`${prefix}-${field}`}
                  value={fields[field]}
                  disabled={pending}
                  required={field === "firstName" || field === "lastName"}
                  type={field === "email" ? "email" : "text"}
                  maxLength={field === "email" ? 254 : 120}
                  onChange={(event) => onFieldsChange({ ...fields, [field]: event.target.value })}
                />
              </div>
            ))}
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={`${prefix}-source`}>{labels.source}</Label>
              <Select
                value={fields.source || undefined}
                disabled={pending}
                onValueChange={(source) => onFieldsChange({ ...fields, source })}
              >
                <SelectTrigger id={`${prefix}-source`} className="w-full">
                  <SelectValue placeholder={tr(labels, "sources.choose")} />
                </SelectTrigger>
                <SelectContent>
                  {SOURCE_CODES.map((code) => (
                    <SelectItem key={code} value={code}>
                      {tr(labels, `sources.${code}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={pending}>
                {labels.cancel}
              </Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? labels.loading : labels.add}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Stage actions of an application. `buttons` (detail page): "Avanzar a …", "Volver a …" and a
 * separate soft-red "Rechazar". `menu` (rows and cards): the same actions in a "…" menu.
 */
export function ApplicationActions({
  row,
  stages,
  labels,
  pending,
  reasons,
  reasonsStatus,
  onRetryReasons,
  onTransition,
  variant = "menu",
  menuExtra,
  hidePrimary = false,
}: {
  row: ApplicationRow;
  stages: readonly RecruitingStage[];
  labels: Labels;
  pending?: boolean;
  /** The company's rejection reasons (the dialog offers the active ones). */
  reasons?: readonly RejectionReason[];
  /** Query state of the reasons: "Rechazar" stays and the dialog waits or offers a retry. */
  reasonsStatus?: "pending" | "error" | "success";
  onRetryReasons?: () => void;
  onTransition?: (row: ApplicationRow, transition: Transition) => void;
  variant?: "menu" | "buttons";
  /** Extra menu entries (e.g. "Abrir postulación"). */
  menuExtra?: ReactNode;
  /** Buttons variant: the page shows its own primary action (e.g. "Preparar alta"). */
  hidePrimary?: boolean;
}) {
  const [choice, setChoice] = useState<TransitionChoice>();
  const [reason, setReason] = useState("");
  const [reasonCode, setReasonCode] = useState("");
  const reasonId = useId();
  const codeId = useId();
  const warningId = useId();
  const triggerId = useId();
  const activeReasons = (reasons ?? []).filter(({ active }) => active);
  const { next, previous, rejectStage } = stageMoves(row, stages);
  // ATS-12: "Rechazar" no longer disappears while the reasons load, when they fail or when none
  // is active.
  const reasonsState = rejectAvailability(
    reasonsStatus ?? (reasons ? "success" : "pending"),
    activeReasons.length,
  );
  // With no active reason the dialog says so (confirm stays disabled) instead of hiding it.
  const canReject = Boolean(onTransition && rejectStage);
  const active = row.status === "active" && onTransition;
  const canReopen = row.status === "rejected" && onTransition;
  const choose = (transition: TransitionChoice) => {
    setReason("");
    setReasonCode("");
    setChoice(transition);
    if (transition.action === "reject" && reasonsState === "error") onRetryReasons?.();
  };
  const ready =
    choice?.action === "move" ||
    (choice?.action === "reject" && Boolean(reasonCode)) ||
    (choice?.action === "reopen" && Boolean(reason.trim()));
  const stageName = (id?: string) =>
    stages.find((stage) => stage.id === id)?.name ?? labels.unknownStage;
  const name = candidateName(row);
  const confirmLabel =
    choice?.action === "reject"
      ? tr(labels, "application.rejectConfirm")
      : choice?.action === "reopen"
        ? tr(labels, "application.reopenConfirm")
        : choice
          ? tr(labels, "application.moveConfirm", { stage: stageName(choice.toStageId) })
          : "";

  let controls: ReactNode;
  if (variant === "buttons") {
    controls = (
      <>
        {active && next && !hidePrimary && (
          <Button disabled={pending} onClick={() => choose({ action: "move", toStageId: next.id })}>
            {tr(labels, "application.advance", { stage: next.name })}
            <ArrowRight aria-hidden="true" />
          </Button>
        )}
        {active && previous && (
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => choose({ action: "move", toStageId: previous.id })}
          >
            <ArrowLeft aria-hidden="true" />
            {tr(labels, "application.goBack", { stage: previous.name })}
          </Button>
        )}
        {active && canReject && rejectStage && (
          <Button
            variant="outline"
            disabled={pending}
            className="border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800"
            onClick={() => choose({ action: "reject", toStageId: rejectStage.id })}
          >
            <XCircle aria-hidden="true" />
            {labels.reject}
          </Button>
        )}
        {canReopen && (
          <Button variant="outline" disabled={pending} onClick={() => choose({ action: "reopen" })}>
            <RotateCcw aria-hidden="true" />
            {labels.reopen}
          </Button>
        )}
      </>
    );
  } else {
    const items = [
      active && next && (
        <DropdownMenuItem
          key="next"
          onSelect={() => choose({ action: "move", toStageId: next.id })}
        >
          <MoveRight aria-hidden="true" />
          {tr(labels, "application.advance", { stage: next.name })}
        </DropdownMenuItem>
      ),
      active && previous && (
        <DropdownMenuItem
          key="previous"
          onSelect={() => choose({ action: "move", toStageId: previous.id })}
        >
          <ArrowLeft aria-hidden="true" />
          {tr(labels, "application.goBack", { stage: previous.name })}
        </DropdownMenuItem>
      ),
      active && canReject && rejectStage && (
        <DropdownMenuItem
          key="reject"
          className="text-red-700 focus:text-red-800"
          onSelect={() => choose({ action: "reject", toStageId: rejectStage.id })}
        >
          <XCircle aria-hidden="true" />
          {labels.reject}
        </DropdownMenuItem>
      ),
      canReopen && (
        <DropdownMenuItem key="reopen" onSelect={() => choose({ action: "reopen" })}>
          <RotateCcw aria-hidden="true" />
          {labels.reopen}
        </DropdownMenuItem>
      ),
    ].filter(Boolean);
    if (!items.length && !menuExtra) return null;
    controls = (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            id={triggerId}
            variant="ghost"
            size="icon"
            disabled={pending}
            aria-label={tr(labels, "pipeline.rowActions", { name })}
          >
            <Ellipsis aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {menuExtra}
          {menuExtra && items.length > 0 && <DropdownMenuSeparator />}
          {items}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <>
      {controls}
      <Dialog
        open={Boolean(choice)}
        onOpenChange={(open) => {
          if (!open) setChoice(undefined);
        }}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            const trigger = document.getElementById(triggerId);
            if (trigger && !(trigger instanceof HTMLButtonElement && trigger.disabled)) {
              event.preventDefault();
              trigger.focus();
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {choice?.action === "move"
                ? tr(labels, "application.moveTitle", { name })
                : `${choice ? labels[choice.action] : ""} · ${name}`}
            </DialogTitle>
            {choice && (
              <DialogDescription>
                {labels[`${choice.action}Description`]}
                {choice.toStageId && (
                  <span className="mt-2 flex flex-wrap items-center gap-2 font-medium text-foreground">
                    {stageName(row.stageId)}
                    <ArrowRight className="h-4 w-4" aria-label="→" />
                    {stageName(choice.toStageId)}
                  </span>
                )}
              </DialogDescription>
            )}
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!choice || pending || !ready || !onTransition) return;
              const note = reason.trim();
              onTransition(
                row,
                choice.action === "move"
                  ? choice
                  : choice.action === "reject"
                    ? { ...choice, reasonCode, note: note || undefined }
                    : { ...choice, note },
              );
              setChoice(undefined);
            }}
          >
            {choice?.action === "reject" && reasonsState === "loading" && (
              <p role="status" className="text-sm text-muted-foreground">
                {labels.reasonsLoading}
              </p>
            )}
            {choice?.action === "reject" && reasonsState === "error" && (
              <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
                <p className="text-destructive">{labels.reasonsError}</p>
                {onRetryReasons && (
                  <Button type="button" size="sm" variant="outline" onClick={onRetryReasons}>
                    {labels.reasonsRetry}
                  </Button>
                )}
              </div>
            )}
            {choice?.action === "reject" && reasonsState === "none" && (
              <p role="alert" className="text-sm text-muted-foreground">
                {labels.reasonsNone}
              </p>
            )}
            {choice?.action === "reject" && reasonsState === "ready" && (
              <div className="grid gap-1.5">
                <Label htmlFor={codeId}>{labels.reasonCode}</Label>
                <Select value={reasonCode} onValueChange={setReasonCode}>
                  <SelectTrigger id={codeId} className="w-full" aria-required="true">
                    <SelectValue placeholder={labels.reasonPlaceholder} />
                  </SelectTrigger>
                  <SelectContent>
                    {activeReasons.map((entry) => (
                      <SelectItem key={entry.code} value={entry.code}>
                        {reasonLabel(labels, entry.code, reasons)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {choice && choice.action !== "move" && (
              <div className="grid gap-1.5">
                <Label htmlFor={reasonId} required={choice.action === "reopen"}>
                  {choice.action === "reject" ? labels.noteOptional : labels.reopenNote}
                </Label>
                <Textarea
                  id={reasonId}
                  required={choice.action === "reopen"}
                  maxLength={500}
                  aria-describedby={warningId}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
                <p id={warningId} className="text-sm text-muted-foreground">
                  {labels.noteWarning}
                </p>
              </div>
            )}
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  {labels.cancel}
                </Button>
              </DialogClose>
              <Button
                type="submit"
                variant={choice?.action === "reject" ? "destructive" : "default"}
                disabled={pending || !ready}
              >
                {confirmLabel}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function CandidateCell({
  row,
  renderName,
  showEmail = true,
}: {
  row: ApplicationRow;
  renderName: (row: ApplicationRow) => ReactNode;
  showEmail?: boolean;
}) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <InitialsAvatar name={candidateName(row)} size="sm" />
      <span className="min-w-0">
        {renderName(row)}
        {showEmail && row.candidate.email && (
          <span className="block truncate text-xs text-muted-foreground">
            {row.candidate.email}
          </span>
        )}
      </span>
    </span>
  );
}

export function ApplicationRows({
  rows,
  stages,
  mode,
  labels,
  renderName,
  renderActions,
  jobClosed = false,
}: {
  rows: readonly ApplicationRow[];
  stages: readonly RecruitingStage[];
  mode: BoardMode;
  labels: Labels;
  renderName: (row: ApplicationRow) => ReactNode;
  renderActions?: (row: ApplicationRow) => ReactNode;
  /** Closed or archived vacancy: open applications are "unresolved", not active. */
  jobClosed?: boolean;
}) {
  const stageOf = (row: ApplicationRow) =>
    stages.find(({ id }) => id === row.stageId)?.name ?? labels.unknownStage;
  const unresolved = (row: ApplicationRow) =>
    jobClosed && row.status === "active" ? (
      <ToneBadge tone="neutral">{tr(labels, "pipeline.unresolved")}</ToneBadge>
    ) : null;
  const stageAge = (row: ApplicationRow) => {
    if (!row.stageEnteredAt || row.status !== "active") return null;
    const days = daysInStage(row.stageEnteredAt);
    return days === 0
      ? tr(labels, "pipeline.inStageToday")
      : tr(labels, "pipeline.inStageDays", { count: days });
  };
  if (mode === "board")
    return (
      <div className="relative">
        <div
          className="flex gap-3 overflow-x-auto pb-3"
          aria-label={labels.board}
          role="region"
          tabIndex={0}
        >
          {stages.map((stage) => {
            const inStage = rows.filter(({ stageId }) => stageId === stage.id);
            return (
              <section
                key={stage.id}
                aria-label={stage.name}
                className="w-64 shrink-0 space-y-3 rounded-xl border bg-muted/40 p-3"
              >
                <h2 className="flex items-center justify-between gap-2 text-sm font-semibold">
                  <span className="truncate">{stage.name}</span>
                  <span className="grid h-6 min-w-6 place-items-center rounded-full bg-card px-1.5 text-xs tabular-nums text-muted-foreground">
                    {inStage.length}
                  </span>
                </h2>
                {inStage.length ? (
                  <ul className="space-y-2">
                    {inStage.map((row) => (
                      <li
                        key={row.id}
                        className="space-y-2 rounded-lg border bg-card p-3 shadow-xs"
                      >
                        <div className="flex items-start justify-between gap-1">
                          <CandidateCell row={row} renderName={renderName} showEmail={false} />
                          {renderActions?.(row)}
                        </div>
                        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          {row.status !== "active" && (
                            <ApplicationStatusBadge
                              status={row.status}
                              label={labels.statuses[row.status]}
                            />
                          )}
                          {unresolved(row)}
                          {stageAge(row) && (
                            <span className="font-medium text-foreground">{stageAge(row)}</span>
                          )}
                          <span>
                            {tr(labels, "pipeline.lastActivity", {
                              when: relativeTime(row.updatedAt, labels.lang),
                            })}
                          </span>
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">{labels.stageEmpty}</p>
                )}
              </section>
            );
          })}
        </div>
        {stages.length > 3 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-background to-transparent"
          />
        )}
        {stages.length > 3 && (
          <p className="mt-1 text-xs text-muted-foreground md:hidden">
            {tr(labels, "pipeline.scrollHint")}
          </p>
        )}
      </div>
    );
  return (
    <>
      <div className="hidden overflow-hidden rounded-xl border bg-card md:block">
        <Table>
          <TableHeader>
            <TableRow className="[&>th]:whitespace-nowrap">
              <TableHead scope="col">{tr(labels, "pipeline.columns.candidate")}</TableHead>
              <TableHead scope="col">{tr(labels, "pipeline.columns.stage")}</TableHead>
              <TableHead scope="col">{tr(labels, "pipeline.columns.inStage")}</TableHead>
              <TableHead scope="col">{tr(labels, "pipeline.columns.updated")}</TableHead>
              <TableHead scope="col">{tr(labels, "pipeline.columns.source")}</TableHead>
              <TableHead scope="col">
                <span className="sr-only">{labels.move}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="max-w-72 whitespace-normal">
                  <CandidateCell row={row} renderName={renderName} />
                </TableCell>
                <TableCell>
                  <span className="flex flex-wrap items-center gap-1.5">
                    <StageBadge status={row.status} name={stageOf(row)} />
                    {row.status === "hired" && (
                      <ApplicationStatusBadge status="hired" label={labels.statuses.hired} />
                    )}
                    {unresolved(row)}
                  </span>
                </TableCell>
                <TableCell className="whitespace-nowrap tabular-nums text-muted-foreground">
                  {stageAge(row) ?? "—"}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  <RelativeTime iso={row.updatedAt} />
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {sourceLabel(labels, row.source)}
                </TableCell>
                <TableCell className="w-12 text-right">{renderActions?.(row)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="divide-y overflow-hidden rounded-xl border bg-card md:hidden">
        {rows.map((row) => (
          <li key={row.id} className="flex items-start gap-2 p-3">
            <div className="min-w-0 flex-1 space-y-1.5">
              <CandidateCell row={row} renderName={renderName} />
              <div className="flex flex-wrap items-center gap-2 pl-9 text-xs text-muted-foreground">
                <StageBadge status={row.status} name={stageOf(row)} />
                {unresolved(row)}
                {stageAge(row) && <span>{stageAge(row)}</span>}
                <RelativeTime iso={row.updatedAt} />
              </div>
            </div>
            {renderActions?.(row)}
          </li>
        ))}
      </ul>
    </>
  );
}

const HISTORY_ICON = {
  "application.created": FilePlus2,
  "application.stage_changed": MoveRight,
  "application.hired": UserPlus,
} as const;

export function ApplicationActivity({
  history,
  stages,
  labels,
  reasons,
}: {
  history: readonly ApplicationHistoryEntry[];
  stages: readonly RecruitingStage[];
  labels: Labels;
  locale?: "es" | "en";
  reasons?: readonly RejectionReason[];
}) {
  const stageName = (id: string) =>
    stages.find((stage) => stage.id === id)?.name ?? labels.unknownStage;
  if (!history.length)
    return <p className="text-sm text-muted-foreground">{tr(labels, "activity.empty")}</p>;
  return (
    <ol className="relative space-y-5 border-l pl-6">
      {history.map((event) => {
        const rejected = event.type === "application.stage_changed" && Boolean(event.reasonCode);
        const Icon = rejected
          ? XCircle
          : (HISTORY_ICON[event.type as keyof typeof HISTORY_ICON] ?? MoveRight);
        return (
          <li key={event.id} className="relative space-y-1">
            <span
              className={cn(
                "absolute -left-[2.15rem] grid h-7 w-7 place-items-center rounded-full border bg-card",
                rejected ? "text-red-700" : "text-ciruela",
              )}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <p className="font-medium">
              {event.type === "application.created"
                ? labels.created
                : event.type === "application.stage_changed"
                  ? labels.stageChanged
                  : labels.hired}
            </p>
            {event.type === "application.stage_changed" && (
              <>
                <p className="flex flex-wrap items-center gap-1.5 text-sm">
                  {stageName(event.fromStageId)}
                  <ArrowRight className="h-3.5 w-3.5" aria-label="→" />
                  {stageName(event.toStageId)}
                </p>
                {event.reasonCode && (
                  <p className="text-sm">
                    {labels.reasonCode}: {reasonLabel(labels, event.reasonCode, reasons)}
                  </p>
                )}
                {event.note && (
                  <p className="text-sm whitespace-pre-wrap text-muted-foreground">
                    {labels.note}: {event.note}
                  </p>
                )}
              </>
            )}
            <p className="text-xs text-muted-foreground">
              <RelativeTime iso={event.occurredAt} />
            </p>
          </li>
        );
      })}
    </ol>
  );
}
