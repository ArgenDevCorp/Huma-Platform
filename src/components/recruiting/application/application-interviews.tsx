import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import {
  addRecruitingInterviewNoteFn,
  commandRecruitingInterviewFn,
  getRecruitingInterviewCalendarFn,
  listRecruitingInterviewActivityFn,
  submitRecruitingInterviewEvaluationFn,
} from "@/lib/recruiting-interviews.functions";

type Props = {
  orgId: string;
  jobId: string;
  applicationId: string;
  userId: string;
  canEdit: boolean;
};
type Action =
  | { kind: "note"; body: string }
  | { kind: "schedule"; startsAt: string; durationMinutes: number }
  | { kind: "cancel"; interviewId: string; expectedVersion: number }
  | { kind: "evaluate"; interviewId: string; score: number; feedback: string };

export function ApplicationInterviews({ orgId, jobId, applicationId, userId, canEdit }: Props) {
  const { lang } = useT();
  const es = lang === "es";
  const cancel = es ? "Cancelar entrevista" : "Cancel interview";
  const evaluation = es ? "Enviar evaluación" : "Submit assessment";
  const labels =
    lang === "es"
      ? {
          notes: "Notas internas",
          add: "Guardar nota",
          interviews: "Entrevistas",
          date: "Fecha y hora local",
          duration: "Duración en minutos",
          schedule: "Agendar para mí",
          empty: "Sin actividad registrada",
          error: "No se pudo completar la operación.",
          retry: "Reintentar",
          loading: "Cargando…",
          calendar: "Descargar calendario",
          cancelled: "Cancelada",
          ratings: "Evaluaciones",
        }
      : {
          notes: "Internal notes",
          add: "Save note",
          interviews: "Interviews",
          date: "Local date and time",
          duration: "Duration in minutes",
          schedule: "Schedule for myself",
          empty: "No activity recorded",
          error: "The operation could not be completed.",
          retry: "Retry",
          loading: "Loading…",
          calendar: "Download calendar",
          cancelled: "Cancelled",
          ratings: "Assessments",
        };
  const scope = { orgId, jobId, applicationId };
  const [note, setNote] = useState("");
  const [date, setDate] = useState("");
  const [minutes, setMinutes] = useState(30);
  const [downloadError, setDownloadError] = useState(false);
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
      } else if (action.kind === "schedule") {
        const result = await commandRecruitingInterviewFn({
          data: {
            ...scope,
            action: "schedule",
            startsAt: action.startsAt,
            durationMinutes: action.durationMinutes,
            interviewerUserId: userId,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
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
              <time className="text-xs text-muted-foreground" dateTime={row.createdAt}>
                {dateFormat.format(new Date(row.createdAt))}
              </time>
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
          {activity.data.interviews.map((row) => (
            <li key={row.id} className="rounded border p-3">
              <div className="flex flex-wrap items-center gap-3">
                <time dateTime={row.startsAt}>{dateFormat.format(new Date(row.startsAt))}</time>
                <span>{row.durationMinutes} min</span>
                {row.cancelledAt && <span>{labels.cancelled}</span>}
                <Button type="button" variant="outline" onClick={() => void download(row.id)}>
                  {labels.calendar}
                </Button>
                {canEdit && !row.cancelledAt && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={mutation.isPending}
                    onClick={() => {
                      if (
                        window.confirm(es ? "¿Cancelar esta entrevista?" : "Cancel this interview?")
                      )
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
                        {es ? "Puntaje (1 a 5)" : "Score (1 to 5)"}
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
                        {es ? "Comentarios" : "Feedback"}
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
          ))}
        </ul>
        {canEdit && (
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              const start = new Date(date);
              if (Number.isFinite(start.getTime()))
                mutation.mutate({
                  kind: "schedule",
                  startsAt: start.toISOString(),
                  durationMinutes: minutes,
                });
            }}
          >
            <label className="grid gap-1 text-sm">
              {labels.date}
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
                value={minutes}
                onChange={(event) => setMinutes(event.target.valueAsNumber)}
              />
            </label>
            <Button disabled={mutation.isPending} type="submit">
              {labels.schedule}
            </Button>
          </form>
        )}
      </section>
      {activity.data.evaluations.length > 0 && (
        <section>
          <h3 className="font-semibold">{labels.ratings}</h3>
          <ul>
            {activity.data.evaluations.map((row) => (
              <li key={row.interviewId}>
                {row.score}/5 {row.feedback}
              </li>
            ))}
          </ul>
        </section>
      )}
      {(mutation.isError || downloadError) && (
        <p role="alert" className="text-sm text-destructive">
          {labels.error}
        </p>
      )}
    </div>
  );
}
