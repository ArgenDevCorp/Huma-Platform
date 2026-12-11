/**
 * PL-11: confirmation before giving or taking full access (owner / admin) and before
 * suspending a member, saying what the person gains or loses. Cancel leaves the role select
 * as it was (it is controlled by the saved role).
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
import type { MemberConfirmation } from "@/lib/admin/member-confirmation";
import { useT } from "@/lib/i18n";

export type PendingMemberChange = {
  name: string;
  confirmation: MemberConfirmation;
  run: () => Promise<unknown>;
};

export function MemberChangeDialog({
  pending,
  busy,
  onClose,
}: {
  pending: PendingMemberChange | null;
  busy: boolean;
  onClose: () => void;
}) {
  const { t } = useT();
  const c = pending?.confirmation;
  const role = (r: string) => t(`admin.members.roles.${r}`);
  const name = pending?.name ?? "";
  const title =
    c?.kind === "promote"
      ? t("admin.members.confirm.promoteTitle", { name, role: role(c.to) })
      : c?.kind === "demote"
        ? t("admin.members.confirm.demoteTitle", { name, role: role(c.to) })
        : t("admin.members.confirm.suspendTitle", { name });
  const body =
    c?.kind === "promote"
      ? t(`admin.members.confirm.promote_${c.to}`)
      : c?.kind === "demote"
        ? t(`admin.members.confirm.demote_${c.from}`)
        : t("admin.members.confirm.suspend");
  const action =
    c?.kind === "promote"
      ? t("admin.members.confirm.promoteAction", { role: c ? role(c.to) : "" })
      : c?.kind === "demote"
        ? t("admin.members.confirm.demoteAction")
        : t("admin.members.confirm.suspendAction");
  return (
    <AlertDialog open={pending !== null} onOpenChange={(o) => !o && !busy && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{body}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t("admin.members.confirm.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            className={c?.kind === "promote" ? undefined : "bg-destructive hover:bg-destructive/90"}
            onClick={(e) => {
              e.preventDefault();
              if (!pending || busy) return;
              void pending.run().finally(onClose);
            }}
          >
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
