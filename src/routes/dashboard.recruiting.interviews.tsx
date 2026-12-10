import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CalendarClock, Clock, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  BackLink,
  EmptyState,
  InitialsAvatar,
  RecruitingPageHeader,
  timeZoneLabel,
  ToneBadge,
} from "@/components/recruiting/recruiting-ui";
import { humaHead } from "@/lib/page-head";
import { translate, useT } from "@/lib/i18n";
import { useModuleAccess } from "@/lib/people/hooks";
import { listMyInterviewsFn } from "@/lib/recruiting-my-interviews.functions";

export const Route = createFileRoute("/dashboard/recruiting/interviews")({
  head: () =>
    humaHead(translate("ats.myInterviews.title"), translate("ats.myInterviews.description")),
  component: MyInterviews,
});

type Entry = Awaited<ReturnType<typeof listMyInterviewsFn>>[number];
type Group = "today" | "upcoming" | "pending" | "done";

function dayKey(iso: string, timeZone: string) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

function MyInterviews() {
  const { session } = Route.useRouteContext();
  const { t, lang } = useT();
  const access = useModuleAccess().recruiting;
  const orgId = session.activeOrganizationId ?? "";
  const canRead = Boolean(orgId) && (access === "view" || access === "edit");
  const query = useQuery({
    queryKey: ["recruiting-my-interviews", orgId, session.user.id],
    queryFn: () => listMyInterviewsFn({ data: { orgId } }),
    enabled: canRead,
    retry: false,
    gcTime: 0,
  });
  const locale = lang === "en" ? "en-US" : "es-AR";
  const format = (iso: string, timeZone: string, options: Intl.DateTimeFormatOptions) => {
    try {
      return new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(new Date(iso));
    } catch {
      return new Date(iso).toLocaleString();
    }
  };
  const now = Date.now();
  const groupOf = (entry: Entry): Group => {
    const end = Date.parse(entry.startsAt) + entry.durationMinutes * 60000;
    const today = dayKey(new Date(now).toISOString(), entry.timezone);
    if (end >= now) return dayKey(entry.startsAt, entry.timezone) === today ? "today" : "upcoming";
    return !entry.cancelledAt && !entry.evaluated ? "pending" : "done";
  };
  const groups: { id: Group; title: string; items: Entry[] }[] = (
    [
      { id: "today", title: t("atsUi.myInterviews.today") },
      { id: "upcoming", title: t("atsUi.myInterviews.upcoming") },
      { id: "pending", title: t("atsUi.myInterviews.pending") },
      { id: "done", title: t("atsUi.myInterviews.done") },
    ] as const
  ).map((group) => {
    const items = (query.data ?? []).filter((entry) => groupOf(entry) === group.id);
    items.sort((a, b) =>
      group.id === "today" || group.id === "upcoming"
        ? Date.parse(a.startsAt) - Date.parse(b.startsAt)
        : Date.parse(b.startsAt) - Date.parse(a.startsAt),
    );
    return { ...group, items };
  });

  function item(entry: Entry, group: Group) {
    const evaluate = group === "pending" && entry.canOpen;
    return (
      <li key={entry.interviewId} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <InitialsAvatar name={entry.candidateName} />
          <div className="min-w-0 space-y-0.5">
            <p className="font-medium wrap-anywhere">{entry.candidateName}</p>
            <p className="text-sm text-muted-foreground wrap-anywhere">{entry.jobTitle}</p>
            <p className="flex flex-wrap items-center gap-1 text-sm">
              <Clock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              <time dateTime={entry.startsAt}>
                {format(entry.startsAt, entry.timezone, { hour: "2-digit", minute: "2-digit" })}
              </time>
              <span className="text-muted-foreground">
                · {t("ats.myInterviews.minutes", { minutes: String(entry.durationMinutes) })} ·{" "}
                {timeZoneLabel(entry.timezone, lang)}
              </span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 pl-12 sm:pl-0">
          {entry.cancelledAt ? (
            <ToneBadge tone="neutral">{t("ats.interviews.cancelled")}</ToneBadge>
          ) : entry.evaluated ? (
            <ToneBadge tone="success">{t("ats.myInterviews.evaluated")}</ToneBadge>
          ) : group === "pending" ? (
            <ToneBadge tone="warning">{t("atsUi.interviews.pendingBadge")}</ToneBadge>
          ) : null}
          {entry.canOpen ? (
            <Button asChild size="sm" variant={evaluate ? "default" : "outline"}>
              <Link
                to="/dashboard/recruiting/jobs/$jobId/applications/$applicationId"
                params={{ jobId: entry.jobId, applicationId: entry.applicationId }}
                search={{
                  stageId: undefined,
                  status: undefined,
                  view: undefined,
                  tab: "interviews",
                }}
              >
                {evaluate && <Star aria-hidden="true" />}
                {evaluate ? t("atsUi.myInterviews.evaluate") : t("atsUi.myInterviews.open")}
              </Link>
            </Button>
          ) : (
            <span className="text-xs text-muted-foreground">{t("ats.myInterviews.noAccess")}</span>
          )}
        </div>
      </li>
    );
  }

  function byDay(items: Entry[], group: Group) {
    const days = new Map<string, Entry[]>();
    for (const entry of items) {
      const key = dayKey(entry.startsAt, entry.timezone);
      days.set(key, [...(days.get(key) ?? []), entry]);
    }
    return [...days.values()].map((entries) => (
      <div key={entries[0].interviewId} className="overflow-hidden rounded-xl border bg-card">
        {group !== "today" && (
          <p className="border-b bg-muted/40 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground first-letter:uppercase">
            {format(entries[0].startsAt, entries[0].timezone, {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </p>
        )}
        <ul className="divide-y">{entries.map((entry) => item(entry, group))}</ul>
      </div>
    ));
  }

  return (
    <section className="space-y-6 pb-20 lg:pb-0">
      <RecruitingPageHeader
        back={
          <BackLink to="/dashboard/recruiting/jobs" search={{ status: undefined }}>
            {t("atsUi.pipeline.back")}
          </BackLink>
        }
        title={t("atsUi.myInterviews.title")}
        subtitle={t("atsUi.myInterviews.subtitle")}
      />
      {!canRead && (
        <EmptyState role="alert" icon={CalendarClock} title={t("ats.common.unavailable")} />
      )}
      {canRead && query.isPending && <p role="status">{t("ats.common.loading")}</p>}
      {canRead && query.isError && (
        <EmptyState
          role="alert"
          icon={CalendarClock}
          title={t("ats.myInterviews.error")}
          action={
            <Button type="button" variant="outline" onClick={() => void query.refetch()}>
              {t("ats.common.retry")}
            </Button>
          }
        />
      )}
      {query.data?.length === 0 && (
        <EmptyState
          icon={CalendarClock}
          title={t("atsUi.myInterviews.emptyTitle")}
          description={t("atsUi.myInterviews.emptyBody")}
        />
      )}
      {groups
        .filter((group) => group.items.length > 0)
        .map((group) => (
          <section
            key={group.id}
            className="space-y-3"
            aria-labelledby={`my-interviews-${group.id}`}
          >
            <h2
              id={`my-interviews-${group.id}`}
              className="flex items-center gap-2 text-lg font-semibold"
            >
              {group.title}
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                {group.items.length}
              </span>
            </h2>
            <div className="space-y-3">{byDay(group.items, group.id)}</div>
          </section>
        ))}
    </section>
  );
}
