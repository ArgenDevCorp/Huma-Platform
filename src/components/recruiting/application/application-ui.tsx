import { useId, useState, type ReactNode } from "react";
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
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type {
  ApplicationHistoryEntry,
  RecruitingApplication,
  RecruitingCandidate,
  RecruitingStage,
} from "@/lib/recruiting/contracts";
import { atsApplication as spanish } from "@/locales/es/atsApplication";
import { atsApplication as english } from "@/locales/en/atsApplication";

export type Labels = typeof spanish;
export const applicationLabels = (lang: "en" | "es"): Labels => (lang === "es" ? spanish : english);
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
  | (Exclude<TransitionChoice, { action: "move" }> & { reason: string });
export const candidateName = (row: ApplicationRow) =>
  `${row.candidate.firstName} ${row.candidate.lastName}`;

export function AddApplicationDialog({
  open,
  onOpenChange,
  fields,
  onFieldsChange,
  onSubmit,
  pending,
  error,
  labels,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fields: AddFields;
  onFieldsChange: (fields: AddFields) => void;
  onSubmit: () => void;
  pending: boolean;
  error?: string;
  labels: Labels;
}) {
  const prefix = useId();
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next);
      }}
    >
      <DialogTrigger asChild>
        <Button>{labels.add}</Button>
      </DialogTrigger>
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
            {(["firstName", "lastName", "email", "source"] as const).map((field) => (
              <div className="grid gap-1.5" key={field}>
                <Label htmlFor={`${prefix}-${field}`}>{labels[field]}</Label>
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

export function ApplicationActions({
  row,
  stages,
  labels,
  pending,
  onTransition,
}: {
  row: ApplicationRow;
  stages: readonly RecruitingStage[];
  labels: Labels;
  pending?: boolean;
  onTransition: (row: ApplicationRow, transition: Transition) => void;
}) {
  const [choice, setChoice] = useState<TransitionChoice>();
  const [reason, setReason] = useState("");
  const reasonId = useId();
  const triggerId = useId();
  const regular = stages.filter(({ type }) => type !== "hired" && type !== "rejected");
  const current = regular.findIndex(({ id }) => id === row.stageId);
  const destinations =
    current < 0 ? [] : regular.filter((_stage, index) => Math.abs(current - index) === 1);
  const rejected = stages.filter(({ type }) => type === "rejected");
  if (
    row.status === "hired" ||
    (row.status === "active" && !destinations.length && !rejected.length)
  )
    return null;
  const choose = (transition: TransitionChoice) => {
    setReason("");
    setChoice(transition);
  };
  const dialogTitle = choice ? labels[choice.action] : "";
  const stageName = (id?: string) =>
    stages.find((stage) => stage.id === id)?.name ?? labels.unknownStage;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            id={triggerId}
            variant="outline"
            size="sm"
            disabled={pending}
            aria-label={`${row.status === "rejected" ? labels.reopen : labels.move} · ${candidateName(row)}`}
          >
            {row.status === "rejected" ? labels.reopen : labels.move}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {row.status === "active" ? (
            <>
              {destinations.map((stage) => (
                <DropdownMenuItem
                  key={stage.id}
                  onSelect={() => choose({ action: "move", toStageId: stage.id })}
                >
                  {stage.name}
                </DropdownMenuItem>
              ))}
              {rejected.map((stage) => (
                <DropdownMenuItem
                  key={stage.id}
                  onSelect={() => choose({ action: "reject", toStageId: stage.id })}
                >
                  {labels.reject} · {stage.name}
                </DropdownMenuItem>
              ))}
            </>
          ) : (
            <DropdownMenuItem onSelect={() => choose({ action: "reopen" })}>
              {labels.reopen}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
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
              {dialogTitle} · {candidateName(row)}
            </DialogTitle>
            {choice && (
              <DialogDescription>
                {labels[`${choice.action}Description`]}
                {choice.toStageId && (
                  <span className="mt-1 block">
                    {stageName(row.stageId)} → {stageName(choice.toStageId)}
                  </span>
                )}
              </DialogDescription>
            )}
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!choice || pending || (choice.action !== "move" && !reason.trim())) return;
              onTransition(
                row,
                choice.action === "move" ? choice : { ...choice, reason: reason.trim() },
              );
              setChoice(undefined);
            }}
          >
            {choice?.action !== "move" && (
              <div className="grid gap-1.5">
                <Label htmlFor={reasonId}>{labels.reason}</Label>
                <Textarea
                  id={reasonId}
                  required
                  maxLength={500}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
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
                disabled={pending || (choice?.action !== "move" && !reason.trim())}
              >
                {labels.confirm}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function ApplicationRows({
  rows,
  stages,
  mode,
  labels,
  renderName,
  renderActions,
}: {
  rows: readonly ApplicationRow[];
  stages: readonly RecruitingStage[];
  mode: BoardMode;
  labels: Labels;
  renderName: (row: ApplicationRow) => ReactNode;
  renderActions?: (row: ApplicationRow) => ReactNode;
}) {
  if (mode === "board")
    return (
      <div className="flex gap-3 overflow-x-auto pb-2" aria-label={labels.board}>
        {stages.map((stage) => {
          const inStage = rows.filter(({ stageId }) => stageId === stage.id);
          return (
            <section
              key={stage.id}
              className="w-60 shrink-0 space-y-3 rounded-lg border bg-muted/30 p-3"
            >
              <h2 className="flex items-center justify-between gap-2 font-semibold">
                {stage.name}
                <Badge variant="outline">{inStage.length}</Badge>
              </h2>
              {inStage.length ? (
                <ul className="space-y-2">
                  {inStage.map((row) => (
                    <li key={row.id} className="space-y-2 rounded-md border bg-card p-3">
                      {renderName(row)}
                      <p className="text-sm text-muted-foreground">{labels.statuses[row.status]}</p>
                      {renderActions?.(row)}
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
    );
  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{labels.name}</TableHead>
            <TableHead scope="col">{labels.stages}</TableHead>
            <TableHead scope="col" className="hidden sm:table-cell">
              {labels.status}
            </TableHead>
            {renderActions && (
              <TableHead scope="col" className="sr-only">
                {labels.move}
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell className="whitespace-normal">
                {renderName(row)}
                <span className="block text-xs text-muted-foreground sm:hidden">
                  {labels.statuses[row.status]}
                </span>
              </TableCell>
              <TableCell className="whitespace-normal">
                {stages.find(({ id }) => id === row.stageId)?.name ?? labels.unknownStage}
              </TableCell>
              <TableCell className="hidden sm:table-cell">{labels.statuses[row.status]}</TableCell>
              {renderActions && <TableCell className="text-right">{renderActions(row)}</TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function ApplicationActivity({
  history,
  stages,
  labels,
  locale,
}: {
  history: readonly ApplicationHistoryEntry[];
  stages: readonly RecruitingStage[];
  labels: Labels;
  locale: "es" | "en";
}) {
  const formatter = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const stageName = (id: string) =>
    stages.find((stage) => stage.id === id)?.name ?? labels.unknownStage;
  if (!history.length)
    return <p className="text-sm text-muted-foreground">{labels.activityEmpty}</p>;
  return (
    <ol className="divide-y">
      {history.map((event) => (
        <li key={event.id} className="space-y-1 py-3">
          <p className="font-medium">
            {event.type === "application.created"
              ? labels.created
              : event.type === "application.stage_changed"
                ? labels.stageChanged
                : labels.hired}
          </p>
          {event.type === "application.stage_changed" && (
            <p className="text-sm">
              {stageName(event.fromStageId)} → {stageName(event.toStageId)}
            </p>
          )}
          <time dateTime={event.occurredAt} className="text-sm text-muted-foreground">
            {formatter.format(new Date(event.occurredAt))}
          </time>
        </li>
      ))}
    </ol>
  );
}
