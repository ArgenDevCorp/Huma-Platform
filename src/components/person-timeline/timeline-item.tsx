/** One timeline entry: icon and color per group (plus text), title, detail and actor. */
import {
  Briefcase,
  CalendarOff,
  ClipboardList,
  DollarSign,
  FileText,
  Flag,
  MessageSquare,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { absenceTypeLabel } from "@/components/absences/shared";
import { formatMoney, formatPercent } from "@/lib/compensation/money";
import { formatDate } from "@/lib/people/display";
import { useT } from "@/lib/i18n";
import type { TimelineItem as Item } from "@/lib/timeline/types";
import { cn } from "@/lib/utils";
import { groupOf, type TimelineGroup } from "./timeline-filters";

const ICONS: Record<TimelineGroup, typeof Flag> = {
  stages: UserRound,
  job: Briefcase,
  data: ClipboardList,
  salary: DollarSign,
  absences: CalendarOff,
  documents: FileText,
  surveys: MessageSquare,
  milestones: Flag,
};

const COLORS: Record<TimelineGroup, string> = {
  stages: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  job: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
  data: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200",
  salary: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  absences: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  documents: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200",
  surveys: "bg-pink-100 text-pink-800 dark:bg-pink-950 dark:text-pink-200",
  milestones: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200",
};

export function TimelineEntry({
  item,
  percent,
  onVoid,
}: {
  item: Item;
  /** % against the previous salary (computed by the list). */
  percent?: number | null;
  onVoid?: (entryId: string) => void;
}) {
  const { t, lang } = useT();
  const group = groupOf(item.kind);
  const Icon = ICONS[group];
  const v = (value: string | null | undefined) =>
    value
      ? t(`timeline.values.${value}`) === `timeline.values.${value}`
        ? value
        : t(`timeline.values.${value}`)
      : t("timeline.detail.none");
  const d = (iso: string) => formatDate(iso, lang);
  const lines: string[] = [];
  const data = item.data;

  switch (data.kind) {
    case "hired":
    case "onboarding_started":
    case "onboarding_completed":
    case "exit_cancelled":
    case "exit_completed":
    case "reactivated":
    case "hire_cancelled":
    case "hire_reopened":
      if (data.fromStage && data.toStage && data.fromStage !== data.toStage)
        lines.push(t("timeline.detail.stage", { from: v(data.fromStage), to: v(data.toStage) }));
      break;
    case "offboarding_started":
      lines.push(
        t(item.upcoming ? "timeline.detail.exitScheduled" : "timeline.detail.exitDate", {
          date: d(data.exitDate),
        }),
      );
      if (data.exitType) lines.push(t("timeline.detail.exitType", { type: v(data.exitType) }));
      if (data.reason) lines.push(t("timeline.detail.exitReason", { reason: data.reason }));
      break;
    case "job_changed":
      for (const c of data.changes) {
        const fmt = (x: string | null) =>
          ["modality", "contract_type", "work_schedule"].includes(c.field)
            ? v(x)
            : (x ?? t("timeline.detail.none"));
        lines.push(`${t(`timeline.fields.${c.field}`)}: ${fmt(c.from)} → ${fmt(c.to)}`);
      }
      if (data.reason) lines.push(t("timeline.detail.reason", { reason: data.reason }));
      break;
    case "profile_updated":
      for (const f of data.fields) lines.push(t(`timeline.fields.${f}`));
      if (data.identity) lines.push(t("timeline.fields.identity"));
      break;
    case "sensitive_updated":
      if (data.fields?.length) lines.push(data.fields.join(", "));
      break;
    case "buddy_changed":
      lines.push(
        t("timeline.detail.buddy", {
          from: data.fromName ?? t("timeline.detail.none"),
          to: data.toName ?? t("timeline.detail.none"),
        }),
      );
      break;
    case "preboarding_submitted":
      lines.push(
        t("timeline.detail.preboarding", { fields: data.fieldsCount, files: data.filesCount }),
      );
      break;
    case "compensation_changed":
      lines.push(
        `${formatMoney(data.amount, data.currency, lang)} · ${t(`compensation.periods.${data.period}`)} · ${t(`compensation.reasons.${data.reason}`)}`,
      );
      if (percent != null)
        lines.push(t("timeline.detail.percent", { value: formatPercent(percent, lang) }));
      break;
    case "absence":
      lines.push(
        `${absenceTypeLabel(t, data.typeKey || data.typeName ? { key: data.typeKey, name: data.typeName ?? "" } : null)} · ${t("timeline.detail.absenceRange", { from: d(data.startOn), to: d(data.endOn), days: data.days })}${data.withProof ? ` · ${t("timeline.detail.withProof")}` : ""}`,
      );
      break;
    case "absence_request":
      lines.push(
        `${absenceTypeLabel(t, data.typeKey || data.typeName ? { key: data.typeKey, name: data.typeName ?? "" } : null)} · ${t("timeline.detail.requestRange", { from: d(data.startOn), to: d(data.endOn) })}`,
      );
      lines.push(
        data.requestKind === "notice" && data.status === "approved"
          ? t("timeline.detail.requestNotice")
          : t(`timeline.requestStatus.${data.status}`) +
              (data.decidedOn
                ? ` · ${t("timeline.detail.decidedOn", { date: d(data.decidedOn) })}`
                : ""),
      );
      break;
    case "onboarding_pulse":
      lines.push(
        t("timeline.detail.pulse", {
          audience: t(`timeline.pulseAudience.${data.audience}`),
          days: data.offsetDays,
          status: t(`timeline.pulseStatus.${data.status}`),
        }),
      );
      break;
    case "onboarding_step_done":
      lines.push(data.title);
      break;
    case "document_sent":
    case "document_signed":
    case "document_declined":
      lines.push(data.name + (data.offline ? ` · ${t("timeline.detail.signedOffline")}` : ""));
      break;
    case "file_added":
      lines.push(data.name);
      break;
    case "document_generated":
      lines.push(data.title);
      break;
    case "survey_invited":
      lines.push(
        t("timeline.detail.survey", {
          name: data.campaignName,
          kind: v(data.surveyKind),
          status: v(data.campaignStatus),
        }),
      );
      break;
    case "leader_alert_sent":
      lines.push(
        t("timeline.detail.leaderAlert", {
          milestone: v(data.milestone),
          date: d(data.milestoneOn),
        }) + (data.done ? ` · ${t("timeline.detail.leaderDone")}` : ""),
      );
      break;
    case "labor_agreement_changed":
      lines.push(
        data.agreementName
          ? t("timeline.detail.agreement", { name: data.agreementName })
          : t("timeline.detail.agreementDefault"),
      );
      if (data.category)
        lines.push(t("timeline.detail.agreementCategory", { category: data.category }));
      break;
    case "work_anniversary":
      lines.push(
        data.years === 1
          ? t("timeline.detail.anniversaryOne")
          : t("timeline.detail.anniversary", { years: data.years }),
      );
      break;
    case "probation_end":
      break;
  }

  const actor =
    item.actor === "user" && item.actorName
      ? t("timeline.by", { name: item.actorName })
      : item.actor === "former"
        ? t("timeline.by", { name: t("timeline.formerUser") })
        : item.actor === "system"
          ? t("timeline.by", { name: t("timeline.system") })
          : null;

  return (
    <li className="relative flex gap-3 pb-4">
      <span
        aria-hidden
        className={cn(
          "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
          COLORS[group],
        )}
      >
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-sm font-medium">{t(`timeline.kinds.${item.kind}`)}</span>
          <time dateTime={item.on} className="text-xs text-muted-foreground">
            {d(item.on)}
          </time>
          {item.upcoming && (
            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wide">
              {t("timeline.upcoming")}
            </span>
          )}
        </div>
        {lines.map((line, i) => (
          <p key={i} className="break-words text-sm text-muted-foreground">
            {line}
          </p>
        ))}
        <div className="flex items-center gap-2">
          {actor && <p className="text-xs text-muted-foreground">{actor}</p>}
          {onVoid && data.kind === "job_changed" && data.entryId && (
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-xs"
              onClick={() => onVoid(data.entryId!)}
            >
              {t("timeline.detail.voidEntry")}
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}
