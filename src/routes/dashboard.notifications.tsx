import { unreadSummary } from "@/lib/notifications/page";
import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { CheckCheck, Trash2 } from "lucide-react";
import { PageTitle } from "@/components/page-title";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  ClearNotificationsDialog,
  NotificationItem,
} from "@/components/notifications/notification-items";
import { localNotif, serverNotif, type Notif } from "@/components/notifications/notification-kinds";
import { humaHead } from "@/lib/page-head";
import { translate, useT } from "@/lib/i18n";
import { clear, markAllRead, markRead, useNotifications } from "@/lib/notification-store";
import { useOrgNotificationActions, useOrgNotificationPages } from "@/lib/org-notifications/hooks";

export const Route = createFileRoute("/dashboard/notifications")({
  head: () =>
    humaHead(
      translate("shell.notifications.pageTitle"),
      translate("shell.notifications.pageDescription"),
    ),
  component: NotificationsPage,
});

/**
 * OPS-10: every notification of the active company for this person, newest first, a page at a
 * time (the bell shows the latest 30). Same visibility as the bell: the server reads them with
 * the caller's RLS. Opening one marks it read.
 */
function NotificationsPage() {
  const { t, lang } = useT();
  const navigate = useNavigate();
  const pages = useOrgNotificationPages();
  const actions = useOrgNotificationActions();
  const local = useNotifications();
  const [confirmClear, setConfirmClear] = useState(false);
  // The browser-local ones only exist on the client (as in the bell).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const server: Notif[] = (pages.data?.pages ?? []).flatMap((p) =>
    p.items.map((n) => serverNotif(n, lang, t)),
  );
  const live: Notif[] = mounted ? local.map(localNotif) : [];
  const all = [...server, ...live];
  const summary = unreadSummary(all.filter((n) => !n.read).length, Boolean(pages.hasNextPage));

  const ignore = (p: Promise<unknown>) => void p.catch(() => {});
  const open = (n: Notif) => {
    if (n.origin === "server") {
      if (!n.read) ignore(actions.markRead(n.id));
    } else {
      markRead(n.id);
    }
    void navigate({ to: n.to, search: n.search });
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <PageTitle>{t("shell.notifications.title")}</PageTitle>
          <p className="mt-1 text-sm text-muted-foreground" aria-live="polite">
            {summary.kind === "exact"
              ? t("shell.notifications.unread", { count: summary.count })
              : summary.kind === "atLeast"
                ? t("shell.notifications.unreadAtLeast", { count: summary.count })
                : summary.kind === "none"
                  ? t("shell.notifications.upToDate")
                  : t("shell.notifications.pageDescription")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="gap-1.5"
            disabled={summary.kind === "none"}
            onClick={() => {
              markAllRead();
              ignore(actions.markAllRead());
            }}
          >
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            {t("shell.notifications.markAllRead")}
          </Button>
          <Button
            variant="outline"
            className="gap-1.5"
            disabled={all.length === 0}
            onClick={() => setConfirmClear(true)}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {t("shell.notifications.clear")}
          </Button>
        </div>
      </div>

      <Card className="overflow-hidden p-0">
        {pages.isPending ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground" aria-busy="true">
            {t("shell.notifications.loading")}
          </p>
        ) : pages.isError && server.length === 0 ? (
          <div className="space-y-3 px-4 py-10 text-center text-sm">
            <p className="text-destructive">{t("shell.notifications.loadError")}</p>
            <Button variant="outline" size="sm" onClick={() => pages.refetch()}>
              {t("settings.retry")}
            </Button>
          </div>
        ) : all.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">
            {t("shell.notifications.empty")}
          </p>
        ) : (
          <ul>
            {all.map((n) => (
              <li key={`${n.origin}-${n.id}`}>
                <NotificationItem n={n} onOpen={open} />
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* A failed "Ver más" (or a failed refresh with items already shown) keeps the list: say
          so next to the button, which retries. */}
      {pages.isError && server.length > 0 && !pages.isFetching && (
        <div role="alert" className="flex flex-wrap items-center justify-center gap-3 text-sm">
          <p className="text-destructive">{t("shell.notifications.loadError")}</p>
          {!pages.hasNextPage && (
            <Button variant="outline" size="sm" onClick={() => pages.refetch()}>
              {t("settings.retry")}
            </Button>
          )}
        </div>
      )}
      {pages.hasNextPage && (
        <div className="flex justify-center">
          <Button
            variant="outline"
            disabled={pages.isFetchingNextPage}
            onClick={() => pages.fetchNextPage()}
          >
            {pages.isFetchingNextPage
              ? t("shell.notifications.loading")
              : pages.isFetchNextPageError
                ? t("settings.retry")
                : t("shell.notifications.loadMore")}
          </Button>
        </div>
      )}

      <ClearNotificationsDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        onConfirm={() => {
          clear();
          ignore(actions.dismissAll());
        }}
      />
    </div>
  );
}
