import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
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

export function ApplicationInterviews({
  orgId,
  jobId,
  applicationId,
  userId,
  canEdit,
  interviewerOptions = [],
}: Props) {
  const { lang } = useT();
  const labels = (lang === "es" ? atsEs : atsEn).interviews;
  const { cancel, evaluation } = labels;
  const scope = { orgId, jobId, applicationId };
  const [note, setNote] = useState("");
  const [date, setDate] = useState("");
  const [minutes, setMinutes] = useState(30);
  const [interviewer, setInterviewer] = useState(userId);
  const [reschedule, setReschedule] = useState<RescheduleDraft>();
  const [formError, setFormError] = useState<string>();
  const [rescheduleError, setRescheduleError] = useState<string>();
  const [feedback, setFeedback] = useState<string>();
  const [downloadError, setDownloadError] = useState(false);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const availableInterviewers = new Map([[userId, labels.self]]);
  // Notes and assessments name their author (review UX): team names, "Yo" or a former member.
  const authorName = (authorId: string | null) =>
    authorId === userId
      ? labels.self
      : (interviewerOptions.find((member) => member.userId === authorId)?.label ??
        labels.formerMember);
  for (const member of interviewerOptions) {
    if (member.userId !== userId) {
      availableInterviewers.set(
        member.userId,
        member.label || `${labels.teammate} · ${member.userId.slice(-8)}`,
      );
    }
  }
  const activity = useQuery({
    queryKey: ["recruiting-interviews", userId, orgId, jobId, applicationId],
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
    onSuccess: async (_, action) => {
      if (action.kind === "note") setNote("");
      if (action.kind === "schedule") setDate("");
      if (action.kind === "reschedule") {
        setReschedule(undefined);
        setFeedback(labels.updated);
      }
      await activity.refetch();
    },
    onError: async (error, action) => {
      if (action.kind !== "reschedule") return;
      if (error.message !== "conflict") {
        setRescheduleError(labels.error);
        return;
      }
      setRescheduleError(labels.conflict);
      setReschedule((draft) => (draft ? { ...draft, needsReview: true } : draft));
      await activity.refetch();
    },
  });
  const dateFormat = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" });

  async function download(interviewId: string) {
    setDownloadError(false);
    try {
      const calendar = await getRecruitingInterviewCalendarFn({ data: { ...scope, interviewId } });
      const url = URL.createObjectURL(new Blob([calendar.content], { type: "text/calendar" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = calendar.filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setDownloadError(true);
    }
  }

  if (activity.isPending) return <p role="status">{labels.loading}</p>;
  if (activity.isError)
    return (
      <div role="alert">
        <p>{labels.error}</p>
        <Button onClick={() => void activity.refetch()}>{labels.retry}</Button>
      </div>
    );
  return (
    <div className="grid gap-6">
      <section className="grid gap-3">
        <h3 className="font-semibold">{labels.notes}</h3>
        {activity.data.notes.length === 0 && (
          <p className="text-sm text-muted-foreground">{labels.empty}</p>
        )}
        <ul className="grid gap-2">
          {activity.data.notes.map((row) => (
            <li key={row.id} className="rounded border p-3">
              <p className="text-xs text-muted-foreground">
                {authorName(row.authorUserId)} ·{" "}
                <time dateTime={row.createdAt}>{dateFormat.format(new Date(row.createdAt))}</time>
              </p>
              <p className="whitespace-pre-wrap wrap-anywhere">{row.body}</p>
            </li>
          ))}
        </ul>
        {canEdit && (
          <form
            className="grid gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (note.trim()) mutation.mutate({ kind: "note", body: note });
            }}
          >
            <textarea
              aria-label={labels.notes}
              maxLength={4000}
              required
              className="rounded border bg-background p-2"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
            <Button className="justify-self-start" disabled={mutation.isPending} type="submit">
              {labels.add}
            </Button>
          </form>
        )}
      </section>
      <section className="grid gap-3">
        <h3 className="font-semibold">{labels.interviews}</h3>
        {activity.data.interviews.length === 0 && (
          <p className="text-sm text-muted-foreground">{labels.empty}</p>
        )}
        <ul className="grid gap-2">
          {activity.data.interviews.map((row) => {
            const draft = reschedule?.interview.id === row.id ? reschedule : undefined;
            return (
              <li key={row.id} className="rounded border p-3">
                <div className="flex flex-wrap items-center gap-3">
                  <time dateTime={row.startsAt}>
                    {dateFormat.format(new Date(row.startsAt))} · {timezone}
                  </time>
                  <span>{row.durationMinutes} min</span>
                  {row.interviewerUserId && (
                    <span className="text-sm text-muted-foreground">
                      {labels.interviewer} ·{" "}
                      {availableInterviewers.get(row.interviewerUserId) ||
                        `${labels.teammate} · ${row.interviewerUserId.slice(-8)}`}
                    </span>
                  )}
                  {row.cancelledAt && <span>{labels.cancelled}</span>}
                  <Button type="button" variant="outline" onClick={() => void download(row.id)}>
                    {labels.calendar}
                  </Button>
                  {canEdit && (!row.cancelledAt || draft) && (
                    <Dialog
                      open={Boolean(draft)}
                      onOpenChange={(next) => {
                        if (mutation.isPending) return;
                        setRescheduleError(undefined);
                        setFeedback(undefined);
                        setReschedule(
                          next
                            ? {
                                interview: row,
                                date: localDateTime(new Date(row.startsAt)),
                                minutes: row.durationMinutes,
                              }
                            : undefined,
                        );
                      }}
                    >
                      <DialogTrigger asChild>
                        <Button
                          variant="outline"
                          disabled={mutation.isPending || Boolean(row.cancelledAt)}
                        >
                          {labels.reschedule}
                        </Button>
                      </DialogTrigger>
                      {draft && (
                        <DialogContent>
                          <DialogHeader>
                            <DialogTitle>{labels.reschedule}</DialogTitle>
                            <DialogDescription>
                              {labels.previous} · {dateFormat.format(new Date(row.startsAt))} ·{" "}
                              {timezone} · {row.durationMinutes} min
                              {row.cancelledAt && ` · ${labels.cancelled}`}
                            </DialogDescription>
                          </DialogHeader>
                          <form
                            className="space-y-4"
                            onSubmit={(event) => {
                              event.preventDefault();
                              if (mutation.isPending || row.cancelledAt || draft.needsReview)
                                return;
                              const value = appointment(draft.date, draft.minutes, timezone);
                              if (!value) {
                                setRescheduleError(labels.invalidTime);
                                return;
                              }
                              setRescheduleError(undefined);
                              mutation.mutate({
                                kind: "reschedule",
                                ...value,
                                interviewId: row.id,
                                expectedVersion: draft.interview.version,
                              });
                            }}
                          >
                            <div className="grid gap-3 sm:grid-cols-2">
                              <label className="grid gap-1 text-sm">
                                {labels.date} · {timezone}
                                <input
                                  type="datetime-local"
                                  required
                                  disabled={mutation.isPending || Boolean(row.cancelledAt)}
                                  className="min-w-0 rounded border bg-background p-2"
                                  value={draft.date}
                                  onChange={(event) =>
                                    setReschedule({ ...draft, date: event.target.value })
                                  }
                                />
                              </label>
                              <label className="grid gap-1 text-sm">
                                {labels.duration}
                                <input
                                  type="number"
                                  min={5}
                                  max={240}
                                  required
                                  disabled={mutation.isPending || Boolean(row.cancelledAt)}
                                  className="w-24 rounded border bg-background p-2"
                                  value={Number.isFinite(draft.minutes) ? draft.minutes : ""}
                                  onChange={(event) =>
                                    setReschedule({ ...draft, minutes: event.target.valueAsNumber })
                                  }
                                />
                              </label>
                            </div>
                            {rescheduleError && (
                              <p role="alert" className="text-sm text-destructive">
                                {rescheduleError}
                              </p>
                            )}
                            {draft.needsReview && !row.cancelledAt && (
                              <Button
                                type="button"
                                variant="secondary"
                                disabled={mutation.isPending}
                                onClick={() => {
                                  setReschedule({ ...draft, interview: row, needsReview: false });
                                  setRescheduleError(undefined);
                                }}
                              >
                                {labels.review}
                              </Button>
                            )}
                            <DialogFooter>
                              <DialogClose asChild>
                                <Button
                                  type="button"
                                  variant="outline"
                                  disabled={mutation.isPending}
                                >
                                  {labels.cancelEdit}
                                </Button>
                              </DialogClose>
                              <Button
                                type="submit"
                                disabled={
                                  mutation.isPending ||
                                  Boolean(row.cancelledAt) ||
                                  draft.needsReview
                                }
                              >
                                {labels.reschedule}
                              </Button>
                            </DialogFooter>
                          </form>
                        </DialogContent>
                      )}
                    </Dialog>
                  )}
                  {canEdit && !row.cancelledAt && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={mutation.isPending}
                      onClick={() => {
                        if (window.confirm(labels.cancelConfirm))
                          mutation.mutate({
                            kind: "cancel",
                            interviewId: row.id,
                            expectedVersion: row.version,
                          });
                      }}
                    >
                      {cancel}
                    </Button>
                  )}
                </div>
                {!row.cancelledAt &&
                  row.interviewerUserId === userId &&
                  !activity.data.evaluations.some(
                    (entry) => entry.interviewId === row.id && entry.authorUserId === userId,
                  ) && (
                    <details className="mt-3 text-sm">
                      <summary>{evaluation}</summary>
                      <form
                        className="mt-2 grid gap-2"
                        onSubmit={(event) => {
                          event.preventDefault();
                          const fields = new FormData(event.currentTarget);
                          mutation.mutate({
                            kind: "evaluate",
                            interviewId: row.id,
                            score: Number(fields.get("score")),
                            feedback: String(fields.get("feedback") ?? ""),
                          });
                        }}
                      >
                        <label className="grid gap-1">
                          {labels.score}
                          <input
                            name="score"
                            type="number"
                            min={1}
                            max={5}
                            required
                            className="w-24 rounded border bg-background p-2"
                          />
                        </label>
                        <label className="grid gap-1">
                          {labels.feedback}
                          <textarea
                            name="feedback"
                            maxLength={4000}
                            className="rounded border bg-background p-2"
                          />
                        </label>
                        <Button
                          className="justify-self-start"
                          type="submit"
                          disabled={mutation.isPending}
                        >
                          {evaluation}
                        </Button>
                      </form>
                    </details>
                  )}
              </li>
            );
          })}
        </ul>
        {canEdit && (
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (mutation.isPending) return;
              const value = appointment(date, minutes, timezone);
              if (!value) {
                setFormError(labels.invalidTime);
                return;
              }
              setFormError(undefined);
              mutation.mutate({
                kind: "schedule",
                ...value,
                interviewerUserId: availableInterviewers.has(interviewer) ? interviewer : userId,
              });
            }}
          >
            <label className="grid gap-1 text-sm">
              {labels.date} · {timezone}
              <input
                type="datetime-local"
                required
                className="rounded border bg-background p-2"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </label>
            <label className="grid gap-1 text-sm">
              {labels.duration}
              <input
                type="number"
                min={5}
                max={240}
                required
                className="w-24 rounded border bg-background p-2"
                value={Number.isFinite(minutes) ? minutes : ""}
                onChange={(event) => setMinutes(event.target.valueAsNumber)}
              />
            </label>
            <label className="grid gap-1 text-sm">
              {labels.interviewer}
              <select
                className="rounded border bg-background p-2"
                value={availableInterviewers.has(interviewer) ? interviewer : userId}
                onChange={(event) => setInterviewer(event.target.value)}
              >
                {[...availableInterviewers].map(([id, name]) => (
                  <option value={id} key={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <Button disabled={mutation.isPending} type="submit">
              {labels.schedule}
            </Button>
          </form>
        )}
        {formError && (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        )}
        {feedback && (
          <p role="status" className="text-sm">
            {feedback}
          </p>
        )}
      </section>
      {activity.data.evaluations.length > 0 && (
        <section>
          <h3 className="font-semibold">{labels.ratings}</h3>
          <ul>
            {activity.data.evaluations.map((row) => (
              <li key={row.interviewId} className="grid gap-1 border-b py-2 last:border-0">
                <span className="text-xs text-muted-foreground">
                  {authorName(row.authorUserId)}
                </span>
                <span>
                  {row.score}/5
                  {row.feedback ? ` · ${row.feedback}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {((mutation.isError && mutation.variables?.kind !== "reschedule") || downloadError) && (
        <p role="alert" className="text-sm text-destructive">
          {labels.error}
        </p>
      )}
    </div>
  );
}
