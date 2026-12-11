/**
 * Text, icon and route of every notification kind, shared by the bell and the "Notificaciones"
 * page (OPS-10). No components here (fast refresh).
 */
import {
  CalendarClock,
  FileSignature,
  FileX,
  HeartPulse,
  Receipt,
  ShieldAlert,
} from "lucide-react";
import { Cake, UserPlus, X } from "lucide-react";
import type { Notification } from "@/lib/notification-store";
import { translate, type Lang } from "@/lib/i18n";
import type { OrgNotificationRow } from "@/lib/files/types";

export type Notif = {
  id: string;
  /** "server": org notification in the database; "client": browser-local store. */
  origin: "server" | "client";
  icon: typeof Cake;
  title: string;
  body: string;
  time: string;
  read: boolean;
  to: string;
  /** Search of `to` (e.g. the tab and the request to open). */
  search?: Record<string, string>;
};

function routeFor(kind: string | undefined, title: string): string {
  const t = `${kind ?? ""} ${title}`.toLowerCase();
  if (t.includes("cumplea") || t.includes("aniversario")) return "/dashboard/calendar";
  if (t.includes("firma") || kind === "sign") return "/dashboard/documents";
  if (t.includes("ingreso") || t.includes("onboarding")) return "/dashboard/onboarding";
  if (t.includes("baja") || kind === "offboarding" || t.includes("offboarding"))
    return "/dashboard/offboarding";
  if (t.includes("encuesta")) return "/dashboard/surveys";
  return "/dashboard/onboarding";
}

/** "Hoy, 14:05" / "Ayer, 09:12" / "3 dic, 18:40" in the active language. */
function formatWhen(
  iso: string,
  lang: Lang,
  t: (key: string, vars?: Record<string, string>) => string,
) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  // Same locale as the client notifications (notification-store `nowLabel`).
  const locale = translate("payroll.locale", undefined, lang);
  const time = d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOfDay(new Date()) - startOfDay(d)) / 86_400_000);
  if (days === 0) return t("shell.notifications.todayAt", { time });
  if (days === 1) return t("shell.notifications.yesterdayAt", { time });
  const date = d.toLocaleDateString(locale, { day: "numeric", month: "short" });
  return t("shell.notifications.dateAt", { date, time });
}

const requestSearch = (n: OrgNotificationRow): Record<string, string> => ({
  tab: "requests",
  ...(n.params.requestId ? { request: n.params.requestId } : {}),
});

/**
 * One entry per server kind: text, icon and route (B14 generalized it; B15 and B20 add theirs).
 * Kinds without an entry never reach here: `toOrgNotificationRow` drops unknown kinds.
 */
const SERVER_KINDS: Record<
  OrgNotificationRow["kind"],
  (
    n: OrgNotificationRow,
    name: string,
    t: (key: string, vars?: Record<string, string | number>) => string,
    lang: Lang,
  ) => Pick<Notif, "icon" | "title" | "body" | "to" | "search">
> = {
  preboarding_submitted: (n, name, t) => {
    const files = n.params.files ?? 0;
    return {
      icon: UserPlus,
      title: t("shell.notifications.preboardingSubmittedTitle"),
      body:
        files > 0
          ? t("shell.notifications.preboardingSubmittedBody", { name, count: files })
          : t("shell.notifications.preboardingSubmittedBodyNoFiles", { name }),
      to: "/dashboard/onboarding",
    };
  },
  // Both land on Ausencias → Solicitudes with the request open (a notice is not "pending", so
  // the tab's default filter would hide it).
  absence_request_hr: (n, name, t) => ({
    icon: CalendarClock,
    title: t("absenceRequestsHr.tab"),
    body: t("absenceRequestsHr.notifications.absence_request_hr", { employee: name }),
    to: "/dashboard/absences",
    search: requestSearch(n),
  }),
  // Never the absence type (it may be a sick leave).
  absence_notice: (n, name, t) => ({
    icon: CalendarClock,
    title: t("absenceRequests.notice"),
    body: t("absenceRequestsHr.notifications.absence_notice", { employee: name }),
    to: "/dashboard/absences",
    search: requestSearch(n),
  }),
  // B15: a payslip rejection links to its batch; a plain B6 rejection to Documents.
  document_declined: (n, name, t) => ({
    icon: FileX,
    title: n.params.batchId
      ? t("shell.notifications.payslipDeclinedTitle")
      : t("shell.notifications.documentDeclinedTitle"),
    body: t("shell.notifications.documentDeclinedBody", {
      name,
      document: n.params.documentName ?? "",
    }),
    to: n.params.batchId ? `/dashboard/payslips/${n.params.batchId}` : "/dashboard/documents",
  }),
  payslip_batch_sent: (n, _name, t) => ({
    icon: Receipt,
    title: t("shell.notifications.payslipBatchSentTitle"),
    body: t("shell.notifications.payslipBatchSentBody", {
      label: n.params.label ?? "",
      dispatched: n.params.dispatched ?? 0,
      failed: n.params.failed ?? 0,
    }),
    to: n.params.batchId ? `/dashboard/payslips/${n.params.batchId}` : "/dashboard/payslips",
  }),
  // B20: check_in never shows a name (even if params carried one by mistake).
  onboarding_attention: (n, name, t) => ({
    icon: HeartPulse,
    title: t("shell.notifications.onboardingAttention.title"),
    body:
      n.params.reason === "overdue_tasks"
        ? t("shell.notifications.onboardingAttention.overdueTasks", { name })
        : n.params.reason === "no_buddy"
          ? t("shell.notifications.onboardingAttention.noBuddy", { name })
          : t("shell.notifications.onboardingAttention.checkIn"),
    to: "/dashboard/onboarding-health",
  }),
  // ATS: owners/admins only (module admin). Never says which threshold tripped.
  recruiting_apply_paused: (n, _name, t, lang) => ({
    icon: ShieldAlert,
    title: t("shell.notifications.recruitingApplyPausedTitle"),
    body: n.params.pausedUntil
      ? t("shell.notifications.recruitingApplyPausedBody", {
          date: new Date(n.params.pausedUntil).toLocaleString(
            translate("payroll.locale", undefined, lang),
            { dateStyle: "short", timeStyle: "short" },
          ),
        })
      : t("shell.notifications.recruitingApplyPausedBodyNoDate"),
    to: "/dashboard/settings/recruiting",
  }),
};

export function serverNotif(
  n: OrgNotificationRow,
  lang: Lang,
  t: (key: string, vars?: Record<string, string | number>) => string,
): Notif {
  const name = n.params.employeeName?.trim() || t("shell.notifications.someone");
  return {
    id: n.id,
    origin: "server",
    ...SERVER_KINDS[n.kind](n, name, t, lang),
    time: formatWhen(n.createdAt, lang, t),
    read: n.read,
  };
}

/** A browser-local notification (notification-store) in the shape of the list. */
export function localNotif(n: Notification): Notif {
  return {
    id: n.id,
    origin: "client",
    icon: n.kind === "sign" ? FileSignature : n.kind === "offboarding" ? X : UserPlus,
    title: n.title,
    body: n.body,
    time: n.time,
    read: n.read,
    to: n.to ?? routeFor(n.kind, n.title),
  };
}
