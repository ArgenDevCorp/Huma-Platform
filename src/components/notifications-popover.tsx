import { useEffect, useState } from "react";
import {
  CalendarClock,
  FileSignature,
  FileX,
  HeartPulse,
  Receipt,
  ShieldAlert,
} from "lucide-react";
import { clear, markAllRead, markRead, useNotifications } from "@/lib/notification-store";
import { Bell, Cake, CalendarPlus, ClipboardCheck, GraduationCap, UserPlus, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { useNavigate } from "@tanstack/react-router";
import { translate, useT, type Lang } from "@/lib/i18n";
import type { OrgNotificationRow } from "@/lib/files/types";
import { useOrgNotificationActions, useOrgNotifications } from "@/lib/org-notifications/hooks";

type Notif = {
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

function serverNotif(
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

export function NotificationsPopover() {
  const { t, lang } = useT();
  const [open, setOpen] = useState(false);
  const notifications = useNotifications();
  // Server items: only members with onboarding:view get rows (RLS); empty while loading.
  const orgNotifications = useOrgNotifications();
  const orgActions = useOrgNotificationActions();
  const navigate = useNavigate();

  const server: Notif[] = orgNotifications.map((n) => serverNotif(n, lang, t));
  const live: Notif[] = notifications.map((n) => ({
    id: n.id,
    origin: "client",
    icon: n.kind === "sign" ? FileSignature : n.kind === "offboarding" ? X : UserPlus,
    title: n.title,
    body: n.body,
    time: n.time,
    read: n.read,
    to: n.to ?? routeFor(n.kind, n.title),
  }));
  // Server items (newest first, as the server orders them) above the browser-local ones.
  const all = [...server, ...live];
  // Read state lives in the browser: until mounted on the client, the server
  // only knows the initial notifications and the counter would show a stale value.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const unread = mounted ? all.filter((i) => !i.read).length : 0;

  // Org-notification actions update the list optimistically and refetch; a failed call only
  // means the item comes back on the next refetch, so errors are not surfaced.
  const ignore = (p: Promise<unknown>) => void p.catch(() => {});
  const markAll = () => {
    markAllRead();
    if (server.some((n) => !n.read)) ignore(orgActions.markAllRead());
  };
  const clearAll = () => {
    clear();
    if (server.length) ignore(orgActions.dismissAll());
  };
  const handleClick = (n: Notif) => {
    if (n.origin === "server") {
      if (!n.read) ignore(orgActions.markRead(n.id));
    } else {
      markRead(n.id);
    }
    setOpen(false);
    navigate({ to: n.to, search: n.search });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          aria-label={t("shell.notifications.title")}
          className="relative grid h-9 w-9 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Bell className="h-4 w-4" />
          {unread > 0 && (
            <span className="absolute right-1.5 top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
              {unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-[min(380px,calc(100vw-24px))] flex-col p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <p className="text-sm font-semibold">{t("shell.notifications.title")}</p>
            <p className="text-xs text-muted-foreground">
              {unread > 0
                ? t("shell.notifications.unread", { count: unread })
                : t("shell.notifications.upToDate")}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="h-8 text-xs"
              onClick={markAll}
              disabled={unread === 0}
            >
              {t("shell.notifications.markAll")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0"
              onClick={clearAll}
              aria-label={t("shell.notifications.clear")}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
        <div data-notification-list className="max-h-[420px] overflow-y-auto overscroll-contain">
          {all.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-muted-foreground">
              {t("shell.notifications.empty")}
            </div>
          ) : (
            all.map((n) => {
              const Icon = n.icon;
              return (
                <Button
                  variant="ghost"
                  key={`${n.origin}-${n.id}`}
                  type="button"
                  onClick={() => handleClick(n)}
                  className={`flex h-auto whitespace-normal w-full cursor-pointer items-start gap-3 border-b border-border/60 px-4 py-3 text-left transition-colors hover:bg-muted/50 ${
                    n.read ? "opacity-60" : "bg-accent/40"
                  }`}
                >
                  <span
                    className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full ${
                      n.read ? "bg-muted text-muted-foreground" : "bg-primary/15 text-primary"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className={`truncate text-sm ${n.read ? "font-medium" : "font-semibold"}`}>
                        {n.title}
                      </p>
                      {!n.read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{n.body}</p>
                    <p className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground/70">
                      {n.time}
                    </p>
                  </div>
                </Button>
              );
            })
          )}
        </div>
        <div className="border-t border-border px-4 py-2.5 text-center">
          <Button
            variant="ghost"
            type="button"
            onClick={() =>
              document
                .querySelector("[data-notification-list]")
                ?.scrollTo({ top: 0, behavior: "smooth" })
            }
            className="cursor-pointer text-xs font-medium text-primary hover:underline"
          >
            {t("shell.notifications.viewAll")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
