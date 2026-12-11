import { useMutation, useQuery } from "@tanstack/react-query";
import { useId, useState, type ReactNode } from "react";
import { CalendarDays, CalendarPlus, Clock, Ellipsis, MessageSquareText, Star } from "lucide-react";
import { toast } from "sonner";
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
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import {
  EmptyState,
  InitialsAvatar,
  RelativeTime,
  timeZoneLabel,
  ToneBadge,
} from "@/components/recruiting/recruiting-ui";
import { useT } from "@/lib/i18n";
import atsEn from "@/locales/en/ats";
import atsEs from "@/locales/es/ats";
import {
  addRecruitingInterviewNoteFn,
  commandRecruitingInterviewFn,
  getRecruitingInterviewCalendarFn,
  listRecruitingInterviewActivityFn,
  submitRecruitingInterviewEvaluationFn,
} from "@/lib/recruiting-interviews.functions";
import type { Interview } from "@/lib/recruiting/interview-schemas";
import { cn } from "@/lib/utils";

type Props = {
  orgId: string;
  jobId: string;
  applicationId: string;
  userId: string;
  canEdit: boolean;
  interviewerOptions?: readonly { userId: string; label?: string }[];
};
type Appointment = { startsAt: string; durationMinutes: number; timezone: string };
type Action =
  | { kind: "note"; body: string }
  | ({ kind: "schedule"; interviewerUserId: string } & Appointment)
  | ({ kind: "reschedule"; interviewId: string; expectedVersion: number } & Appointment)
  | { kind: "cancel"; interviewId: string; expectedVersion: number }
  | { kind: "evaluate"; interviewId: string; score: number; feedback: string };

type RescheduleDraft = {
  interview: Interview;
  date: string;
  minutes: number;
  needsReview?: boolean;
};

function localDateTime(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function appointment(
  date: string,
  durationMinutes: number,
  timezone: string,
): Appointment | undefined {
  const start = new Date(date);
  if (
    !Number.isFinite(start.getTime()) ||
    localDateTime(start) !== date ||
    !Number.isInteger(durationMinutes) ||
    durationMinutes < 5 ||
    durationMinutes > 240
  )
    return undefined;
  return { startsAt: start.toISOString(), durationMinutes, timezone };
}

const activityKey = (userId: string, orgId: string, jobId: string, applicationId: string) =>
  ["recruiting-interviews", userId, orgId, jobId, applicationId] as const;

/** Notes, interviews and evaluations of an application, plus their commands. */
function useInterviewActivity({ orgId, jobId, applicationId, userId }: Props) {
  const scope = { orgId, jobId, applicationId };
  const activity = useQuery({
    queryKey: activityKey(userId, orgId, jobId, applicationId),
    queryFn: () => listRecruitingInterviewActivityFn({ data: scope }),
    retry: false,
    gcTime: 0,
  });
  const mutation = useMutation({
    mutationFn: async (action: Action) => {
      if (action.kind === "note") {
        await addRecruitingInterviewNoteFn({ data: { ...scope, body: action.body } });
      } else if (action.kind === "schedule" || action.kind === "reschedule") {
        const time = {
          startsAt: action.startsAt,
          timezone: action.timezone,
          durationMinutes: action.durationMinutes,
        };
        const result = await commandRecruitingInterviewFn({
          data:
            action.kind === "schedule"
              ? {
                  ...scope,
                  ...time,
                  action: "schedule",
                  interviewerUserId: action.interviewerUserId,
                }
              : {
                  ...scope,
                  ...time,
                  action: "reschedule",
                  interviewId: action.interviewId,
                  expectedVersion: action.expectedVersion,
                },
        });
        if (result.kind !== "ok") throw new Error("conflict");
      } else if (action.kind === "cancel") {
        const result = await commandRecruitingInterviewFn({
          data: {
            ...scope,
            action: "cancel",
            interviewId: action.interviewId,
            expectedVersion: action.expectedVersion,
          },
        });
        if (result.kind !== "ok") throw new Error("conflict");
      } else {
        const result = await submitRecruitingInterviewEvaluationFn({
          data: {
            orgId,
            interviewId: action.interviewId,
            score: action.score,
            feedback: action.feedback,
          },
        });
        if (result.kind !== "ok") throw new Error("conflict");
      }
    },
  });
  return { activity, mutation, scope };
}

function useNames(userId: string, interviewerOptions: Props["interviewerOptions"] = []) {
  const { lang } = useT();
  const labels = (lang === "es" ? atsEs : atsEn).interviews;
  const available = new Map([[userId, labels.self]]);
  for (const member of interviewerOptions) {
    if (member.userId !== userId)
      available.set(
        member.userId,
        member.label || `${labels.teammate} · ${member.userId.slice(-8)}`,
      );
  }
  // Notes and assessments name their author: team names, "Yo" or a former member.
  const authorName = (authorId: string | null) =>
    authorId === userId
      ? labels.self
      : (interviewerOptions.find((member) => member.userId === authorId)?.label ??
        labels.formerMember);
  return { available, authorName, labels };
}

function LoadState({
  pending,
  error,
  onRetry,
  children,
}: {
  pending: boolean;
  error: boolean;
  onRetry: () => void;
  children: ReactNode;
}) {
  const { lang } = useT();
  const labels = (lang === "es" ? atsEs : atsEn).interviews;
  if (pending) return <p role="status">{labels.loading}</p>;
  if (error)
    return (
      <div role="alert" className="space-y-2">
        <p>{labels.error}</p>
        <Button variant="outline" onClick={onRetry}>
          {labels.retry}
        </Button>
      </div>
    );
  return <>{children}</>;
}

/** Internal notes of the team, with the form to add one. */
export function ApplicationNotes(props: Props) {
  const { t } = useT();
  const { activity, mutation } = useInterviewActivity(props);
  const { authorName } = useNames(props.userId, props.interviewerOptions);
  const [note, setNote] = useState("");
  const noteId = useId();
  return (
    <LoadState
      pending={activity.isPending}
      error={activity.isError}
      onRetry={() => void activity.refetch()}
    >
      <div className="grid gap-5">
        {props.canEdit && (
          <form
            className="grid gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!note.trim() || mutation.isPending) return;
              mutation.mutate(
                { kind: "note", body: note },
                {
                  onSuccess: async () => {
                    setNote("");
                    toast.success(t("atsUi.notes.saved"));
                    await activity.refetch();
                  },
                  onError: () => toast.error(t("ats.interviews.error")),
                },
              );
            }}
          >
            <Label htmlFor={noteId} required>
              {t("atsUi.notes.label")}
            </Label>
            <Textarea
              id={noteId}
              maxLength={4000}
              required
              rows={3}
              placeholder={t("atsUi.notes.placeholder")}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
            <Button
              className="justify-self-start"
              disabled={mutation.isPending || !note.trim()}
              type="submit"
            >
              {t("atsUi.notes.add")}
            </Button>
          </form>
        )}
        {activity.data && activity.data.notes.length === 0 ? (
          <EmptyState
            icon={MessageSquareText}
            title={t("atsUi.notes.empty")}
            description={t("atsUi.notes.emptyBody")}
          />
        ) : (
          <ul className="grid gap-3">
            {activity.data?.notes.map((row) => {
              const name = authorName(row.authorUserId);
              return (
                <li key={row.id} className="flex gap-3 rounded-xl border bg-card p-4">
                  <InitialsAvatar name={name} size="sm" />
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">{name}</span> ·{" "}
                      <RelativeTime iso={row.createdAt} />
                    </p>
                    <p className="whitespace-pre-wrap wrap-anywhere text-sm">{row.body}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </LoadState>
  );
}

function ScoreInput({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const { t } = useT();
  return (
    <div role="radiogroup" aria-label={t("ats.interviews.score")} className="flex gap-1">
      {[1, 2, 3, 4, 5].map((score) => (
        <button
          key={score}
          type="button"
          role="radio"
          aria-checked={value === score}
          aria-label={t("atsUi.interviews.score", { score })}
          onClick={() => onChange(score)}
          className={cn(
            "grid h-10 w-10 place-items-center rounded-lg border",
            score <= value ? "border-ciruela bg-lima/60 text-ciruela" : "text-muted-foreground",
          )}
        >
          <Star className={cn("h-4 w-4", score <= value && "fill-current")} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

/** Upcoming and past interviews, each one with its evaluations. */
export function ApplicationInterviews(props: Props) {
  const { userId, canEdit, interviewerOptions } = props;
  const { t, lang } = useT();
  const { activity, mutation, scope } = useInterviewActivity(props);
  const { available, authorName, labels } = useNames(userId, interviewerOptions);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const tzLabel = timeZoneLabel(timezone, lang);
  const [scheduling, setScheduling] = useState(false);
  const [date, setDate] = useState("");
  const [minutes, setMinutes] = useState(30);
  const [interviewer, setInterviewer] = useState(userId);
  const [formError, setFormError] = useState<string>();
  const [reschedule, setReschedule] = useState<RescheduleDraft>();
  const [rescheduleError, setRescheduleError] = useState<string>();
  const [cancelling, setCancelling] = useState<Interview>();
  const [evaluating, setEvaluating] = useState<Interview>();
  const [score, setScore] = useState(0);
  const [feedback, setFeedback] = useState("");
  const formId = useId();
  const dateFormat = new Intl.DateTimeFormat(lang === "en" ? "en" : "es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });

  async function download(interviewId: string) {
    try {
      const calendar = await getRecruitingInterviewCalendarFn({ data: { ...scope, interviewId } });
      const url = URL.createObjectURL(new Blob([calendar.content], { type: "text/calendar" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = calendar.filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error(labels.error);
    }
  }

  const refresh = () => activity.refetch();
  const data = activity.data;
  const now = Date.now();
  const interviews = [...(data?.interviews ?? [])].sort(
    (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt),
  );
  const upcoming = interviews.filter(
    (row) => Date.parse(row.startsAt) + row.durationMinutes * 60000 >= now,
  );
  const past = interviews.filter((row) => !upcoming.includes(row)).reverse();
  const evaluationsOf = (id: string) =>
    (data?.evaluations ?? []).filter((entry) => entry.interviewId === id);
  const canEvaluate = (row: Interview) =>
    !row.cancelledAt &&
    row.interviewerUserId === userId &&
    !evaluationsOf(row.id).some((entry) => entry.authorUserId === userId);

  function card(row: Interview, isPast: boolean) {
    const name = row.interviewerUserId
      ? available.get(row.interviewerUserId) ||
        `${labels.teammate} · ${row.interviewerUserId.slice(-8)}`
      : undefined;
    const evaluations = evaluationsOf(row.id);
    const pendingEvaluation = isPast && !row.cancelledAt && evaluations.length === 0;
    return (
      <li
        key={row.id}
        className={cn("space-y-3 rounded-xl border bg-card p-4", row.cancelledAt && "opacity-70")}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="flex items-center gap-2 font-medium first-letter:uppercase">
              <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <time dateTime={row.startsAt}>{dateFormat.format(new Date(row.startsAt))}</time>
            </p>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                {row.durationMinutes} min · {tzLabel}
              </span>
              {name && (
                <span className="inline-flex items-center gap-1.5">
                  <InitialsAvatar name={name} size="sm" className="h-5 w-5 text-[9px]" />
                  {row.interviewerUserId === userId
                    ? t("atsUi.interviews.withYou")
                    : t("atsUi.interviews.with", { name })}
                </span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {row.cancelledAt ? (
              <ToneBadge tone="neutral">{labels.cancelled}</ToneBadge>
            ) : pendingEvaluation ? (
              <ToneBadge tone="warning">{t("atsUi.interviews.pendingBadge")}</ToneBadge>
            ) : isPast ? (
              <ToneBadge tone="success">{t("atsUi.interviews.evaluated")}</ToneBadge>
            ) : null}
            {canEvaluate(row) && isPast && (
              <Button
                size="sm"
                onClick={() => {
                  setScore(0);
                  setFeedback("");
                  setEvaluating(row);
                }}
              >
                <Star aria-hidden="true" />
                {t("atsUi.interviews.evaluate")}
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={t("atsUi.interviews.actions")}>
                  <Ellipsis aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => void download(row.id)}>
                  {labels.calendar}
                </DropdownMenuItem>
                {canEvaluate(row) && !isPast && (
                  <DropdownMenuItem
                    onSelect={() => {
                      setScore(0);
                      setFeedback("");
                      setEvaluating(row);
                    }}
                  >
                    {t("atsUi.interviews.evaluate")}
                  </DropdownMenuItem>
                )}
                {canEdit && !isPast && !row.cancelledAt && (
                  <>
                    <DropdownMenuItem
                      onSelect={() => {
                        setRescheduleError(undefined);
                        setReschedule({
                          interview: row,
                          date: localDateTime(new Date(row.startsAt)),
                          minutes: row.durationMinutes,
                        });
                      }}
                    >
                      {labels.reschedule}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-red-700 focus:text-red-800"
                      onSelect={() => setCancelling(row)}
                    >
                      {labels.cancel}
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        {evaluations.length > 0 && (
          <ul className="space-y-2 border-t pt-3">
            {evaluations.map((entry) => (
              <li key={`${entry.interviewId}-${entry.authorUserId}`} className="space-y-1 text-sm">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">
                    {entry.authorUserId === userId
                      ? t("atsUi.interviews.ownEvaluation")
                      : t("atsUi.interviews.evaluationBy", {
                          name: authorName(entry.authorUserId),
                        })}
                  </span>
                  <span
                    className="inline-flex items-center gap-0.5 text-ciruela"
                    aria-label={t("atsUi.interviews.score", { score: entry.score })}
                  >
                    {[1, 2, 3, 4, 5].map((value) => (
                      <Star
                        key={value}
                        aria-hidden="true"
                        className={cn(
                          "h-3.5 w-3.5",
                          value <= entry.score ? "fill-current" : "text-muted-foreground/40",
                        )}
                      />
                    ))}
                  </span>
                </p>
                {entry.feedback && (
                  <p className="whitespace-pre-wrap wrap-anywhere text-muted-foreground">
                    {entry.feedback}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  }

  return (
    <LoadState pending={activity.isPending} error={activity.isError} onRetry={() => void refresh()}>
      <div className="grid gap-6">
        {canEdit && (
          <div className="flex justify-end">
            <Button
              onClick={() => {
                setFormError(undefined);
                setScheduling(true);
              }}
            >
              <CalendarPlus aria-hidden="true" />
              {t("atsUi.interviews.schedule")}
            </Button>
          </div>
        )}
        {interviews.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title={t("atsUi.interviews.emptyTitle")}
            description={canEdit ? t("atsUi.interviews.emptyBody") : undefined}
          />
        ) : (
          <>
            {upcoming.length > 0 && (
              <section className="space-y-3">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("atsUi.interviews.upcoming")}
                </h3>
                <ul className="grid gap-3">{upcoming.map((row) => card(row, false))}</ul>
              </section>
            )}
            {past.length > 0 && (
              <section className="space-y-3">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("atsUi.interviews.past")}
                </h3>
                <ul className="grid gap-3">{past.map((row) => card(row, true))}</ul>
              </section>
            )}
          </>
        )}
      </div>

      <Dialog open={scheduling} onOpenChange={(open) => !mutation.isPending && setScheduling(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("atsUi.interviews.schedule")}</DialogTitle>
            <DialogDescription>{tzLabel}</DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (mutation.isPending) return;
              const value = appointment(date, minutes, timezone);
              if (!value) {
                setFormError(labels.invalidTime);
                return;
              }
              setFormError(undefined);
              mutation.mutate(
                {
                  kind: "schedule",
                  ...value,
                  interviewerUserId: available.has(interviewer) ? interviewer : userId,
                },
                {
                  onSuccess: async () => {
                    setDate("");
                    setScheduling(false);
                    toast.success(t("atsUi.interviews.scheduled"));
                    await refresh();
                  },
                  onError: () => setFormError(labels.error),
                },
              );
            }}
          >
            <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
              <div className="grid min-w-0 gap-1.5">
                <Label htmlFor={`${formId}-date`} required>
                  {labels.date}
                </Label>
                <Input
                  id={`${formId}-date`}
                  type="datetime-local"
                  required
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                />
              </div>
              <div className="grid min-w-0 gap-1.5">
                <Label htmlFor={`${formId}-minutes`} required>
                  {labels.duration}
                </Label>
                <Input
                  id={`${formId}-minutes`}
                  type="number"
                  min={5}
                  max={240}
                  required
                  value={Number.isFinite(minutes) ? minutes : ""}
                  onChange={(event) => setMinutes(event.target.valueAsNumber)}
                />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${formId}-interviewer`}>{labels.interviewer}</Label>
              <Select
                value={available.has(interviewer) ? interviewer : userId}
                onValueChange={setInterviewer}
              >
                <SelectTrigger id={`${formId}-interviewer`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[...available].map(([id, name]) => (
                    <SelectItem value={id} key={id}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {formError && (
              <p role="alert" className="text-sm text-destructive">
                {formError}
              </p>
            )}
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline" disabled={mutation.isPending}>
                  {labels.cancelEdit}
                </Button>
              </DialogClose>
              <Button type="submit" disabled={mutation.isPending}>
                {t("atsUi.interviews.schedule")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(reschedule)}
        onOpenChange={(open) => {
          if (mutation.isPending) return;
          if (!open) setReschedule(undefined);
        }}
      >
        {reschedule && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{labels.reschedule}</DialogTitle>
              <DialogDescription>
                {labels.previous} · {dateFormat.format(new Date(reschedule.interview.startsAt))} ·{" "}
                {tzLabel} · {reschedule.interview.durationMinutes} min
              </DialogDescription>
            </DialogHeader>
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                const draft = reschedule;
                if (mutation.isPending || draft.needsReview) return;
                const value = appointment(draft.date, draft.minutes, timezone);
                if (!value) {
                  setRescheduleError(labels.invalidTime);
                  return;
                }
                setRescheduleError(undefined);
                mutation.mutate(
                  {
                    kind: "reschedule",
                    ...value,
                    interviewId: draft.interview.id,
                    expectedVersion: draft.interview.version,
                  },
                  {
                    onSuccess: async () => {
                      setReschedule(undefined);
                      toast.success(labels.updated);
                      await refresh();
                    },
                    onError: async (error) => {
                      if (error.message !== "conflict") {
                        setRescheduleError(labels.error);
                        return;
                      }
                      setRescheduleError(labels.conflict);
                      setReschedule((current) =>
                        current ? { ...current, needsReview: true } : current,
                      );
                      await refresh();
                    },
                  },
                );
              }}
            >
              <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
                <div className="grid min-w-0 gap-1.5">
                  <Label htmlFor={`${formId}-r-date`} required>
                    {labels.date}
                  </Label>
                  <Input
                    id={`${formId}-r-date`}
                    type="datetime-local"
                    required
                    value={reschedule.date}
                    onChange={(event) => setReschedule({ ...reschedule, date: event.target.value })}
                  />
                </div>
                <div className="grid min-w-0 gap-1.5">
                  <Label htmlFor={`${formId}-r-minutes`} required>
                    {labels.duration}
                  </Label>
                  <Input
                    id={`${formId}-r-minutes`}
                    type="number"
                    min={5}
                    max={240}
                    required
                    value={Number.isFinite(reschedule.minutes) ? reschedule.minutes : ""}
                    onChange={(event) =>
                      setReschedule({ ...reschedule, minutes: event.target.valueAsNumber })
                    }
                  />
                </div>
              </div>
              {rescheduleError && (
                <p role="alert" className="text-sm text-destructive">
                  {rescheduleError}
                </p>
              )}
              {reschedule.needsReview && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={mutation.isPending}
                  onClick={() => {
                    const latest = data?.interviews.find(
                      (entry) => entry.id === reschedule.interview.id,
                    );
                    if (!latest || latest.cancelledAt) {
                      setReschedule(undefined);
                      return;
                    }
                    setReschedule({ ...reschedule, interview: latest, needsReview: false });
                    setRescheduleError(undefined);
                  }}
                >
                  {labels.review}
                </Button>
              )}
              <DialogFooter>
                <DialogClose asChild>
                  <Button type="button" variant="outline" disabled={mutation.isPending}>
                    {labels.cancelEdit}
                  </Button>
                </DialogClose>
                <Button type="submit" disabled={mutation.isPending || reschedule.needsReview}>
                  {labels.reschedule}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>

      <AlertDialog
        open={Boolean(cancelling)}
        onOpenChange={(open) => !open && setCancelling(undefined)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{labels.cancelConfirm}</AlertDialogTitle>
            {cancelling && (
              <AlertDialogDescription>
                {dateFormat.format(new Date(cancelling.startsAt))} · {tzLabel}
              </AlertDialogDescription>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{labels.cancelEdit}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (!cancelling) return;
                mutation.mutate(
                  {
                    kind: "cancel",
                    interviewId: cancelling.id,
                    expectedVersion: cancelling.version,
                  },
                  {
                    onSuccess: async () => {
                      toast.success(t("atsUi.interviews.cancelled"));
                      await refresh();
                    },
                    onError: () => toast.error(labels.error),
                  },
                );
                setCancelling(undefined);
              }}
            >
              {labels.cancel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={Boolean(evaluating)} onOpenChange={(open) => !open && setEvaluating(undefined)}>
        {evaluating && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("atsUi.interviews.evaluateTitle")}</DialogTitle>
              <DialogDescription>
                {dateFormat.format(new Date(evaluating.startsAt))} · {tzLabel}
              </DialogDescription>
            </DialogHeader>
            <form
              className="grid gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (!score || mutation.isPending) return;
                mutation.mutate(
                  { kind: "evaluate", interviewId: evaluating.id, score, feedback },
                  {
                    onSuccess: async () => {
                      setEvaluating(undefined);
                      toast.success(t("atsUi.interviews.evaluationSaved"));
                      await refresh();
                    },
                    onError: () => toast.error(labels.error),
                  },
                );
              }}
            >
              <div className="grid gap-1.5">
                <span className="text-sm font-medium">{labels.score}</span>
                <ScoreInput value={score} onChange={setScore} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={`${formId}-feedback`}>{labels.feedback}</Label>
                <Textarea
                  id={`${formId}-feedback`}
                  maxLength={4000}
                  rows={4}
                  value={feedback}
                  onChange={(event) => setFeedback(event.target.value)}
                />
              </div>
              <DialogFooter>
                <DialogClose asChild>
                  <Button type="button" variant="outline">
                    {labels.cancelEdit}
                  </Button>
                </DialogClose>
                <Button type="submit" disabled={!score || mutation.isPending}>
                  {labels.evaluation}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </LoadState>
  );
}
