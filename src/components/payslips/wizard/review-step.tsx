/**
 * Mandatory review (decisions 21 to 23): tabs Assigned / Unassigned / Ambiguous / Excluded and
 * the panel of employees without a payslip. Identifiers are shown masked; employees without
 * mail stay out with a link to their record.
 */
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Eye } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useT } from "@/lib/i18n";
import { useActiveOrg } from "@/lib/people/hooks";
import { maskCuil } from "@/lib/payslips/cuil";
import { joinGroups } from "@/lib/payslips/client/group-pages";
import { missingPayslipEmployeesQueryOptions } from "@/lib/payslips/queries";
import type { PayslipEmployeeOption, PayslipMatchMethod } from "@/lib/payslips/types";
import type { Analysis, DraftItem } from "./analyze";
import { EmployeePicker } from "./employee-picker";
import { ThumbnailDialog } from "./thumbnail-dialog";

export type ReviewItem = DraftItem & {
  employee: PayslipEmployeeOption | null;
  method: PayslipMatchMethod | null;
  status: "assigned" | "unassigned" | "ambiguous";
  why: string | null;
  warnings: string[];
  excluded: boolean;
  uploaded: boolean;
  uploadError: string | null;
};

type Tab = "assigned" | "unassigned" | "ambiguous" | "excluded";

/** Two items for the same employee are ambiguous until one is excluded (decision 18). */
function withDuplicates(items: ReviewItem[]): ReviewItem[] {
  const count = new Map<string, number>();
  for (const i of items) {
    if (i.status === "assigned" && !i.excluded && i.employee) {
      count.set(i.employee.employeeId, (count.get(i.employee.employeeId) ?? 0) + 1);
    }
  }
  return items.map((i) =>
    i.status === "assigned" &&
    !i.excluded &&
    i.employee &&
    (count.get(i.employee.employeeId) ?? 0) > 1
      ? { ...i, status: "ambiguous", why: "repeated_identifier" }
      : i,
  );
}

export function ReviewStep({
  analysis,
  batchId,
  items,
  setItems,
  options,
  manualOnly,
  onBack,
  onContinue,
  canContinue,
}: {
  analysis: Analysis;
  batchId: string;
  items: ReviewItem[];
  setItems: (fn: (prev: ReviewItem[]) => ReviewItem[]) => void;
  options: PayslipEmployeeOption[];
  manualOnly: boolean;
  onBack: () => void;
  onContinue: () => void;
  canContinue: boolean;
}) {
  const { t } = useT();
  const { orgId } = useActiveOrg();
  const [tab, setTab] = useState<Tab>("assigned");
  const [picking, setPicking] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ source: Blob | Uint8Array; pages: number[] } | null>(
    null,
  );
  const missing = useQuery(missingPayslipEmployeesQueryOptions(orgId, batchId));

  const view = useMemo(() => withDuplicates(items), [items]);
  const groups: Record<Tab, ReviewItem[]> = {
    assigned: view.filter((i) => !i.excluded && i.status === "assigned"),
    unassigned: view.filter((i) => !i.excluded && i.status === "unassigned"),
    ambiguous: view.filter((i) => !i.excluded && i.status === "ambiguous"),
    excluded: view.filter((i) => i.excluded),
  };
  const blocked = groups.ambiguous.length > 0;
  const assignedIds = new Set(groups.assigned.map((i) => i.employee?.employeeId));
  const missingRows = (missing.data?.rows ?? []).filter((m) => !assignedIds.has(m.employeeId));

  const update = (key: string, patch: Partial<ReviewItem>) =>
    setItems((prev) => prev.map((p) => (p.key === key ? { ...p, ...patch } : p)));

  const assign = (key: string, o: PayslipEmployeeOption) => {
    const noMail = !o.hasEmail;
    update(key, {
      employee: o,
      method: "manual",
      status: noMail ? "unassigned" : "assigned",
      why: noMail ? "no_email" : null,
      reason: null,
      warnings: o.stage === "exited" ? ["exited"] : [],
    });
  };

  const join = (key: string, dir: -1 | 1) =>
    setItems((prev) => {
      const idx = prev.findIndex((p) => p.key === key);
      const other = prev[idx + dir];
      const self = prev[idx];
      if (!other || self.pageFrom === null || other.pageFrom === null) return prev;
      const g = joinGroups(
        {
          pageFrom: self.pageFrom,
          pageTo: self.pageTo ?? self.pageFrom,
          cuil: self.cuil,
          fileNumber: self.fileNumber,
          reason: self.reason === "multiple_identifiers" ? self.reason : null,
        },
        {
          pageFrom: other.pageFrom,
          pageTo: other.pageTo ?? other.pageFrom,
          cuil: other.cuil,
          fileNumber: other.fileNumber,
          reason: other.reason === "multiple_identifiers" ? other.reason : null,
        },
      );
      const keep = self.employee ? self : other;
      // The assignment only survives when the joined pages carry the CUIL it was made with;
      // otherwise (for example a file-number match joined to a page with an unknown CUIL) the
      // reviewer has to assign it again.
      const keepsMatch = keep.employee !== null && g.cuil === keep.cuil;
      const merged: ReviewItem = {
        ...keep,
        key: self.key,
        pageFrom: g.pageFrom,
        pageTo: g.pageTo,
        cuil: g.cuil,
        reason: g.reason,
        employee: keepsMatch ? keep.employee : null,
        method: keepsMatch ? keep.method : null,
        warnings: keepsMatch ? keep.warnings : [],
        status: g.reason ? "ambiguous" : keepsMatch ? "assigned" : "unassigned",
        why: g.reason ?? (keepsMatch ? keep.why : "not_found"),
      };
      const out = prev.filter((_, i) => i !== idx && i !== idx + dir);
      out.splice(Math.min(idx, idx + dir), 0, merged);
      return out;
    });

  const showPreview = (i: ReviewItem) => {
    if (i.blob) setPreview({ source: i.blob, pages: [1] });
    else if (analysis.bytes && i.pageFrom !== null) {
      const to = i.pageTo ?? i.pageFrom;
      setPreview({
        source: analysis.bytes,
        pages: Array.from({ length: Math.min(3, to - i.pageFrom + 1) }, (_, k) => i.pageFrom! + k),
      });
    }
  };

  const list = groups[tab];

  return (
    <Card className="space-y-4 p-6">
      {manualOnly && (
        <p role="alert" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm">
          {t("payslips.errors.encryption_unavailable")}
        </p>
      )}
      {analysis.ignored.length > 0 && (
        <details className="text-sm text-muted-foreground">
          <summary>{t("payslips.review.ignored", { count: analysis.ignored.length })}</summary>
          <ul className="mt-1 list-inside list-disc">
            {analysis.ignored.slice(0, 50).map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </details>
      )}
      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
        <TabsList>
          {(["assigned", "unassigned", "ambiguous", "excluded"] as const).map((k) => (
            <TabsTrigger key={k} value={k}>
              {t(`payslips.review.tabs.${k}`)} ({groups[k].length})
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {list.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">
          {t("payslips.review.empty")}
        </p>
      ) : (
        <div className="max-h-[28rem] overflow-y-auto rounded border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted text-left">
              <tr>
                <th className="p-2">{t("payslips.review.colSource")}</th>
                <th className="p-2">{t("payslips.review.colIdentifier")}</th>
                <th className="p-2">{t("payslips.review.colEmployee")}</th>
                <th className="p-2">{t("payslips.review.colNotes")}</th>
                <th className="p-2 text-right">{t("payslips.review.colActions")}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((i) => (
                <tr key={i.key} className="border-t align-top">
                  <td className="p-2">
                    {i.pageFrom !== null
                      ? t("payslips.review.pages", { from: i.pageFrom, to: i.pageTo ?? i.pageFrom })
                      : t("payslips.review.file")}
                  </td>
                  <td className="p-2 font-mono text-xs">
                    {i.cuil ? maskCuil(i.cuil) : "—"}
                    {i.fileNumber !== null && <div>#{i.fileNumber}</div>}
                  </td>
                  <td className="p-2">
                    {i.employee ? (
                      <>
                        <div className="font-medium">{i.employee.fullName}</div>
                        <div className="text-xs text-muted-foreground">
                          {i.employee.fileNumber !== null ? `#${i.employee.fileNumber} ` : ""}
                          {i.employee.departmentName ?? ""}
                          {i.method ? ` · ${t(`payslips.methods.${i.method}`)}` : ""}
                        </div>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="space-x-1 p-2">
                    {i.why && <Badge variant="outline">{t(`payslips.reasons.${i.why}`)}</Badge>}
                    {i.warnings.map((w) => (
                      <Badge key={w} variant="secondary">
                        {t(`payslips.warnings.${w}`)}
                      </Badge>
                    ))}
                    {i.uploaded && <Badge>{t("payslips.review.alreadyUploaded")}</Badge>}
                    {i.why === "no_email" && i.employee && (
                      <Link
                        to="/dashboard/people/$employeeId"
                        params={{ employeeId: i.employee.employeeId }}
                        className="text-xs underline"
                      >
                        {t("payslips.review.openRecord")}
                      </Link>
                    )}
                  </td>
                  <td className="space-x-1 whitespace-nowrap p-2 text-right">
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={t("payslips.review.preview")}
                      onClick={() => showPreview(i)}
                    >
                      <Eye className="size-4" />
                    </Button>
                    {!i.excluded && !i.uploaded && (
                      <Button size="sm" variant="outline" onClick={() => setPicking(i.key)}>
                        {i.employee ? t("payslips.review.change") : t("payslips.review.assign")}
                      </Button>
                    )}
                    {i.pageFrom !== null && !i.uploaded && (
                      <>
                        <Button size="sm" variant="ghost" onClick={() => join(i.key, -1)}>
                          {t("payslips.review.joinPrev")}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => join(i.key, 1)}>
                          {t("payslips.review.joinNext")}
                        </Button>
                      </>
                    )}
                    {!i.uploaded && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => update(i.key, { excluded: !i.excluded })}
                      >
                        {i.excluded ? t("payslips.review.include") : t("payslips.review.exclude")}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <details className="rounded border p-3 text-sm">
        <summary className="cursor-pointer font-medium">
          {t("payslips.review.missing", { count: missingRows.length })}
        </summary>
        <ul className="mt-2 max-h-48 overflow-y-auto">
          {missingRows.map((m) => (
            <li key={m.employeeId}>
              {m.fullName} {m.fileNumber !== null ? `#${m.fileNumber}` : ""}
              {!m.hasEmail ? ` · ${t("payslips.warnings.no_email")}` : ""}
            </li>
          ))}
        </ul>
      </details>

      {blocked && (
        <p role="alert" className="text-sm text-destructive">
          {t("payslips.review.resolveAmbiguous")}
        </p>
      )}
      <div className="flex justify-between">
        <Button variant="ghost" onClick={onBack}>
          {t("payslips.wizard.back")}
        </Button>
        <Button disabled={blocked || !canContinue} onClick={onContinue}>
          {t("payslips.review.upload", {
            count: groups.assigned.filter((g) => !g.uploaded).length,
          })}
        </Button>
      </div>

      <EmployeePicker
        open={picking !== null}
        onOpenChange={(v) => !v && setPicking(null)}
        options={options}
        onPick={(o) => picking && assign(picking, o)}
      />
      <ThumbnailDialog
        source={preview?.source ?? null}
        pages={preview?.pages ?? []}
        onClose={() => setPreview(null)}
      />
    </Card>
  );
}
