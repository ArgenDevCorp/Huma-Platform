/**
 * Bulk invitation to the employee portal (B14 T3): records without portal access, each to its
 * default record address (work, else personal). Shows how many fit in today's mail quota and
 * warns above 50 items (the mail provider may delay them). All or nothing.
 */
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n";
import { useActiveOrg } from "@/lib/people/hooks";
import { peopleErrorCode } from "@/lib/people/types";
import { BULK_MAX, BULK_PROVIDER_WARNING } from "@/lib/portal/admin-types";
import { useBulkInviteCandidates, useCreatePortalInvitations } from "@/lib/portal/admin-hooks";

export function BulkInviteButton() {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t("portalAdmin.bulk.open")}
      </Button>
      {open ? <BulkInviteDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function BulkInviteDialog({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  const { orgId } = useActiveOrg();
  const candidates = useBulkInviteCandidates(orgId, true);
  const create = useCreatePortalInvitations(orgId);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const items = useMemo(() => candidates.data?.items ?? [], [candidates.data]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? items.filter((i) => i.name.toLowerCase().includes(q)) : items;
  }, [items, query]);
  const available = candidates.data?.available ?? 0;
  const count = selected.size;

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const onSubmit = () => {
    const payload = items
      .filter((i) => selected.has(i.employeeId))
      .map((i) => ({ employeeId: i.employeeId, email: i.email }));
    create.mutate(payload, {
      onSuccess: (r) => {
        if (r.status === "email_quota_exceeded") {
          toast.error(t("portalAdmin.quotaExceeded", { count: r.available }));
          return;
        }
        toast.success(t("portalAdmin.bulk.sent", { count: r.count }));
        onClose();
      },
      onError: (e) => toast.error(t(`people.errors.${peopleErrorCode(e)}`)),
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("portalAdmin.bulk.title")}</DialogTitle>
          <DialogDescription>
            {t("portalAdmin.bulk.available", { count: available })}
          </DialogDescription>
        </DialogHeader>
        {candidates.isPending ? (
          <p className="text-sm text-muted-foreground">{t("portalAdmin.loading")}</p>
        ) : candidates.isError ? (
          <p className="text-sm">
            {t("portalAdmin.error")}{" "}
            <button
              type="button"
              className="font-semibold underline"
              onClick={() => void candidates.refetch()}
            >
              {t("portalAdmin.retry")}
            </button>
          </p>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("portalAdmin.bulk.empty")}</p>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("portalAdmin.bulk.search")}
                aria-label={t("portalAdmin.bulk.search")}
              />
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setSelected(new Set(visible.slice(0, BULK_MAX).map((i) => i.employeeId)))
                }
              >
                {t("portalAdmin.bulk.selectAll")}
              </Button>
            </div>
            <ul className="max-h-72 space-y-1 overflow-y-auto rounded-md border border-border p-2">
              {visible.map((i) => (
                <li key={i.employeeId} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    id={`bulk-${i.employeeId}`}
                    checked={selected.has(i.employeeId)}
                    onCheckedChange={(v) => toggle(i.employeeId, v === true)}
                  />
                  <label htmlFor={`bulk-${i.employeeId}`} className="min-w-0 flex-1 truncate">
                    {i.name} <span className="text-muted-foreground">· {i.email}</span>
                    {i.pending ? (
                      <span className="ml-1 text-xs text-muted-foreground">
                        ({t("portalAdmin.bulk.pending")})
                      </span>
                    ) : null}
                  </label>
                </li>
              ))}
            </ul>
            {count > BULK_PROVIDER_WARNING ? (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                {t("portalAdmin.bulk.providerWarning", { count: BULK_PROVIDER_WARNING })}
              </p>
            ) : null}
            {count > available ? (
              <p className="text-xs text-destructive">
                {t("portalAdmin.quotaExceeded", { count: available })}
              </p>
            ) : null}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("portalAdmin.cancel")}
          </Button>
          <Button
            onClick={onSubmit}
            disabled={count === 0 || count > BULK_MAX || count > available || create.isPending}
          >
            {t("portalAdmin.bulk.submit", { count })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
