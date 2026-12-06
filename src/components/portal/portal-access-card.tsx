/**
 * Employee portal access of one record (B14 T3): state, invite (only to one of the record's
 * addresses, decision 2), resend, revoke the invitation or the account. Visible with
 * `records:view`; actions with `records:edit` (the server functions check again).
 */
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useT } from "@/lib/i18n";
import { useActiveOrg, useModuleAccess } from "@/lib/people/hooks";
import { peopleErrorCode } from "@/lib/people/types";
import {
  useCreatePortalInvitations,
  useInviteAddresses,
  usePortalAccess,
  useResendPortalInvitation,
  useRevokeEmployeeAccount,
  useRevokePortalInvitation,
} from "@/lib/portal/admin-hooks";

export function PortalAccessCard({ employeeId, exited }: { employeeId: string; exited: boolean }) {
  const { t } = useT();
  const { orgId } = useActiveOrg();
  const access = useModuleAccess();
  const canView = access.records !== "none";
  const canEdit = access.records === "edit";
  const state = usePortalAccess(orgId, employeeId, canView);
  const resend = useResendPortalInvitation(orgId);
  const revoke = useRevokePortalInvitation(orgId);
  const revokeAccount = useRevokeEmployeeAccount(orgId);
  const [inviteOpen, setInviteOpen] = useState(false);

  if (!canView) return null;
  const onError = (e: unknown) => toast.error(t(`people.errors.${peopleErrorCode(e)}`));
  const row = state.data?.[0] ?? null;
  const inv = row?.invitation ?? null;

  let body: React.ReactNode;
  if (state.isPending)
    body = <p className="text-sm text-muted-foreground">{t("portalAdmin.loading")}</p>;
  else if (state.isError) {
    body = (
      <div className="text-sm">
        {t("portalAdmin.error")}{" "}
        <button
          type="button"
          className="font-semibold underline"
          onClick={() => void state.refetch()}
        >
          {t("portalAdmin.retry")}
        </button>
      </div>
    );
  } else if (row?.account) {
    body = (
      <p className="text-sm">
        {t(
          row.account.origin === "member_link"
            ? "portalAdmin.state.memberLink"
            : "portalAdmin.state.active",
          {
            date: row.account.createdAt.slice(0, 10),
          },
        )}
      </p>
    );
  } else if (inv && inv.status === "pending") {
    body = (
      <p className="text-sm">
        {t("portalAdmin.state.pending", {
          email: inv.email,
          date: inv.expiresAt.slice(0, 10),
          count: inv.sendCount,
        })}
      </p>
    );
  } else if (inv && inv.status === "expired") {
    body = <p className="text-sm">{t("portalAdmin.state.expired", { email: inv.email })}</p>;
  } else if (exited) {
    body = <p className="text-sm text-muted-foreground">{t("portalAdmin.state.exited")}</p>;
  } else {
    body = <p className="text-sm text-muted-foreground">{t("portalAdmin.state.none")}</p>;
  }

  return (
    <section
      className="rounded-md border border-border bg-card p-4"
      aria-labelledby="portal-access-title"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <h3 id="portal-access-title" className="text-sm font-semibold">
            {t("portalAdmin.title")}
          </h3>
          {body}
        </div>
        {canEdit && !state.isPending && !state.isError ? (
          <div className="flex flex-wrap gap-2">
            {row?.account ? (
              <Button
                size="sm"
                variant="outline"
                disabled={revokeAccount.isPending}
                onClick={() => {
                  if (!window.confirm(t("portalAdmin.confirmRevokeAccount"))) return;
                  revokeAccount.mutate(employeeId, {
                    onSuccess: () => toast.success(t("portalAdmin.accountRevoked")),
                    onError,
                  });
                }}
              >
                {t("portalAdmin.revokeAccount")}
              </Button>
            ) : null}
            {!row?.account && inv?.status === "pending" ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={resend.isPending || inv.sendCount >= 5}
                  onClick={() =>
                    resend.mutate(inv.id, {
                      onSuccess: () => toast.success(t("portalAdmin.resent")),
                      onError,
                    })
                  }
                >
                  {t("portalAdmin.resend")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={revoke.isPending}
                  onClick={() =>
                    revoke.mutate(inv.id, {
                      onSuccess: () => toast.success(t("portalAdmin.revoked")),
                      onError,
                    })
                  }
                >
                  {t("portalAdmin.revoke")}
                </Button>
              </>
            ) : null}
            {!row?.account && !exited ? (
              <Button size="sm" onClick={() => setInviteOpen(true)}>
                {t(inv?.status === "pending" ? "portalAdmin.inviteAgain" : "portalAdmin.invite")}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      {inviteOpen ? (
        <InviteDialog orgId={orgId} employeeId={employeeId} onClose={() => setInviteOpen(false)} />
      ) : null}
    </section>
  );
}

function InviteDialog({
  orgId,
  employeeId,
  onClose,
}: {
  orgId: string;
  employeeId: string;
  onClose: () => void;
}) {
  const { t } = useT();
  const addresses = useInviteAddresses(orgId, employeeId, true);
  const create = useCreatePortalInvitations(orgId);
  const options = [
    addresses.data?.work ? { kind: "work" as const, email: addresses.data.work } : null,
    addresses.data?.personal ? { kind: "personal" as const, email: addresses.data.personal } : null,
  ].filter((o): o is { kind: "work" | "personal"; email: string } => o !== null);
  const [choice, setChoice] = useState<string>("");
  const selected = choice || options[0]?.email || "";

  const onSubmit = () => {
    create.mutate([{ employeeId, email: selected }], {
      onSuccess: (r) => {
        if (r.status === "email_quota_exceeded") {
          toast.error(t("portalAdmin.quotaExceeded", { count: r.available }));
          return;
        }
        toast.success(t("portalAdmin.invited"));
        onClose();
      },
      onError: (e) => toast.error(t(`people.errors.${peopleErrorCode(e)}`)),
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("portalAdmin.inviteTitle")}</DialogTitle>
          <DialogDescription>{t("portalAdmin.inviteBody")}</DialogDescription>
        </DialogHeader>
        {addresses.isPending ? (
          <p className="text-sm text-muted-foreground">{t("portalAdmin.loading")}</p>
        ) : addresses.isError ? (
          <p className="text-sm">{t("portalAdmin.error")}</p>
        ) : options.length === 0 ? (
          <p className="text-sm">{t("portalAdmin.noAddress")}</p>
        ) : (
          <RadioGroup value={selected} onValueChange={setChoice} className="space-y-2">
            {options.map((o) => (
              <div key={o.kind} className="flex items-center gap-2">
                <RadioGroupItem id={`addr-${o.kind}`} value={o.email} />
                <Label htmlFor={`addr-${o.kind}`} className="font-normal">
                  {t(`portalAdmin.address.${o.kind}`)}: {o.email}
                </Label>
              </div>
            ))}
          </RadioGroup>
        )}
        <p className="text-xs text-muted-foreground">{t("portalAdmin.otherAddressHint")}</p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("portalAdmin.cancel")}
          </Button>
          <Button onClick={onSubmit} disabled={!selected || create.isPending}>
            {t("portalAdmin.send")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
