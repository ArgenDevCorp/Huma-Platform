/**
 * Links members (leaders, HR) with their own employee record (B14 T3, decision 3). Owner/admin
 * only. Suggests the record whose work email matches the member's email, but never links on
 * its own: an admin picks and confirms.
 */
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { OrgMemberRow } from "@/lib/admin/types";
import { useT } from "@/lib/i18n";
import { rosterQueryOptions } from "@/lib/people/queries";
import { peopleErrorCode } from "@/lib/people/types";
import {
  useLinkMemberEmployee,
  useMemberEmployeeLinks,
  useUnlinkMemberEmployee,
} from "@/lib/portal/admin-hooks";

export function MemberEmployeeLinks({
  orgId,
  members,
}: {
  orgId: string;
  members: readonly OrgMemberRow[];
}) {
  const { t } = useT();
  const links = useMemberEmployeeLinks(orgId, true);
  const roster = useQuery(rosterQueryOptions(orgId));
  const link = useLinkMemberEmployee(orgId);
  const unlink = useUnlinkMemberEmployee(orgId);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const onError = (e: unknown) => toast.error(t(`people.errors.${peopleErrorCode(e)}`));

  const linkedEmployees = new Set((links.data ?? []).map((l) => l.employeeId));
  const employees = (roster.data && "rows" in roster.data ? roster.data.rows : []).filter(
    (e) => e.stage !== "exited" && !linkedEmployees.has(e.id),
  );
  const active = members.filter((m) => m.status === "active");

  return (
    <Card className="space-y-3 p-5">
      <div>
        <h3 className="font-semibold">{t("portalAdmin.members.title")}</h3>
        <p className="text-xs text-muted-foreground">{t("portalAdmin.members.hint")}</p>
      </div>
      {links.isPending || roster.isPending ? (
        <p className="text-sm text-muted-foreground">{t("portalAdmin.loading")}</p>
      ) : links.isError ? (
        <p className="text-sm">{t("portalAdmin.error")}</p>
      ) : (
        <ul className="divide-y divide-border">
          {active.map((m) => {
            const current = links.data.find((l) => l.membershipId === m.membershipId);
            const name =
              [m.firstName, m.lastName].filter(Boolean).join(" ") || m.email || m.membershipId;
            const suggestion = m.email
              ? employees.find((e) => e.workEmail?.toLowerCase() === m.email?.toLowerCase())
              : undefined;
            const pick = picks[m.membershipId] ?? suggestion?.id ?? "";
            return (
              <li
                key={m.membershipId}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
              >
                <span className="min-w-0 truncate">{name}</span>
                {current ? (
                  <span className="flex items-center gap-2">
                    <span className="text-muted-foreground">
                      {t("portalAdmin.members.linkedTo", { name: current.employeeName })}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={unlink.isPending}
                      onClick={() =>
                        unlink.mutate(m.membershipId, {
                          onSuccess: () => toast.success(t("portalAdmin.members.unlinked")),
                          onError,
                        })
                      }
                    >
                      {t("portalAdmin.members.unlink")}
                    </Button>
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <Select
                      value={pick}
                      onValueChange={(v) => setPicks((p) => ({ ...p, [m.membershipId]: v }))}
                    >
                      <SelectTrigger
                        className="w-56"
                        aria-label={t("portalAdmin.members.pick", { name })}
                      >
                        <SelectValue placeholder={t("portalAdmin.members.pickPlaceholder")} />
                      </SelectTrigger>
                      <SelectContent>
                        {employees.map((e) => (
                          <SelectItem key={e.id} value={e.id}>
                            {e.fullName}
                            {suggestion?.id === e.id
                              ? ` (${t("portalAdmin.members.suggested")})`
                              : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      size="sm"
                      disabled={!pick || link.isPending}
                      onClick={() => {
                        const emp = employees.find((e) => e.id === pick);
                        if (
                          !window.confirm(
                            t("portalAdmin.members.confirm", {
                              member: name,
                              employee: emp?.fullName ?? "",
                            }),
                          )
                        ) {
                          return;
                        }
                        link.mutate(
                          { membershipId: m.membershipId, employeeId: pick },
                          {
                            onSuccess: () => toast.success(t("portalAdmin.members.linked")),
                            onError,
                          },
                        );
                      }}
                    >
                      {t("portalAdmin.members.link")}
                    </Button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
