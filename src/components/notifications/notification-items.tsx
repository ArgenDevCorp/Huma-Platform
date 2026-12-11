/**
 * Shared pieces of the notifications bell and the "Notificaciones" page (OPS-10): one row and the
 * "Limpiar" confirmation.
 */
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
import { useT } from "@/lib/i18n";
import type { Notif } from "./notification-kinds";

/** One notification: a button that marks it read and opens its page. */
export function NotificationItem({ n, onOpen }: { n: Notif; onOpen: (n: Notif) => void }) {
  const { t } = useT();
  const Icon = n.icon;
  return (
    <Button
      variant="ghost"
      type="button"
      onClick={() => onOpen(n)}
      className={`flex h-auto w-full cursor-pointer items-start gap-3 whitespace-normal rounded-none border-b border-border/60 px-4 py-3 text-left transition-colors hover:bg-muted/50 ${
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
          {!n.read && (
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary">
              <span className="sr-only">{t("shell.notifications.unreadBadge")}</span>
            </span>
          )}
        </div>
        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{n.body}</p>
        <p className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground/70">
          {n.time}
        </p>
      </div>
    </Button>
  );
}

/**
 * OPS-10: "Limpiar" asks first. It dismisses every notification of this company for this person
 * (not only the ones on screen), and there is no way back.
 */
export function ClearNotificationsDialog({
  open,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const { t } = useT();
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("shell.notifications.clearConfirmTitle")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("shell.notifications.clearConfirmBody")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>
            {t("shell.notifications.clearConfirmAction")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
