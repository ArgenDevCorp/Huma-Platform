import { useEffect, useState } from "react";
import { Bell, X } from "lucide-react";
import { Link, useNavigate } from "@tanstack/react-router";
import { clear, markAllRead, markRead, useNotifications } from "@/lib/notification-store";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import {
  ClearNotificationsDialog,
  NotificationItem,
} from "@/components/notifications/notification-items";
import { localNotif, serverNotif, type Notif } from "@/components/notifications/notification-kinds";
import { useT } from "@/lib/i18n";
import { useOrgNotificationActions, useOrgNotifications } from "@/lib/org-notifications/hooks";

export function NotificationsPopover() {
  const { t, lang } = useT();
  const [open, setOpen] = useState(false);
  const notifications = useNotifications();
  // Server items: only members with onboarding:view get rows (RLS); empty while loading.
  const orgNotifications = useOrgNotifications();
  const orgActions = useOrgNotificationActions();
  const navigate = useNavigate();

  const server: Notif[] = orgNotifications.map((n) => serverNotif(n, lang, t));
  const live: Notif[] = notifications.map(localNotif);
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
  // OPS-10: asks first (it dismisses every notification, not only these).
  const [confirmClear, setConfirmClear] = useState(false);
  const clearAll = () => {
    clear();
    ignore(orgActions.dismissAll());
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
              onClick={() => {
                setOpen(false);
                setConfirmClear(true);
              }}
              disabled={all.length === 0}
              aria-label={t("shell.notifications.clear")}
              title={t("shell.notifications.clear")}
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
            all.map((n) => (
              <NotificationItem key={`${n.origin}-${n.id}`} n={n} onOpen={handleClick} />
            ))
          )}
        </div>
        <div className="border-t border-border px-4 py-2.5 text-center">
          {/* OPS-10: the full, paginated list. */}
          <Button
            asChild
            variant="ghost"
            className="text-xs font-medium text-primary hover:underline"
          >
            <Link to="/dashboard/notifications" onClick={() => setOpen(false)}>
              {t("shell.notifications.viewAll")}
            </Link>
          </Button>
        </div>
      </PopoverContent>
      <ClearNotificationsDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        onConfirm={clearAll}
      />
    </Popover>
  );
}
