import { useEffect, useState } from "react";
import { FileSignature } from "lucide-react";
import { peopleStore, usePeopleStore } from "@/lib/people-store";
import { Bell, Cake, CalendarPlus, ClipboardCheck, GraduationCap, UserPlus, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { useNavigate } from "@tanstack/react-router";
import { useT } from "@/lib/i18n";

type Notif = {
  id: string;
  icon: typeof Cake;
  title: string;
  body: string;
  time: string;
  read: boolean;
  to: string;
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

export function NotificationsPopover() {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const store = usePeopleStore();
  const navigate = useNavigate();

  const live: Notif[] = store.notifications.map((n) => ({
    id: n.id,
    icon: n.kind === "sign" ? FileSignature : n.kind === "offboarding" ? X : UserPlus,
    title: n.title,
    body: n.body,
    time: n.time,
    read: n.read,
    to: n.to ?? routeFor(n.kind, n.title),
  }));
  const all = live;
  // Read state lives in the browser: until mounted on the client, the server
  // only knows the initial notifications and the counter would show a stale value.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const unread = mounted ? all.filter((i) => !i.read).length : 0;

  const markAll = () => peopleStore.markAllRead();
  const clearAll = () => peopleStore.clearNotifications();
  const handleClick = (n: Notif) => {
    peopleStore.markRead(n.id);
    setOpen(false);
    navigate({ to: n.to });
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
                  key={n.id}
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
