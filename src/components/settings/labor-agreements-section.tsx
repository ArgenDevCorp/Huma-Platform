/**
 * Ajustes → Convenios y vacaciones (B17 T9): agreements with counts by origin, create from template,
 * edit rules, union days, defaults (company, department, location) and bulk assignment. Visible
 * with absences, payroll or records view (UI gating only; every RPC checks again).
 */
import { useState } from "react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n";
import {
  useAgreementAccess,
  useAgreementMutations,
  useAgreementTemplates,
  useLaborAgreements,
} from "@/lib/labor-agreements/hooks";
import type {
  AgreementListItem,
  AgreementOrigin,
  AgreementsOverview,
} from "@/lib/labor-agreements/types";
import { agreementRowActions } from "@/lib/labor-agreements/access";
import { useModuleAccess } from "@/lib/people/hooks";
import { peopleErrorCode } from "@/lib/people/types";
import { AgreementEditor } from "@/components/labor-agreements/agreement-editor";
import { AgreementDaysEditor } from "@/components/labor-agreements/agreement-days-editor";
import { AssignDialog } from "@/components/labor-agreements/assign-dialog";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm shadow-sm disabled:opacity-60";
const ORIGINS: AgreementOrigin[] = ["employee", "department", "location", "organization"];

export function LaborAgreementsSection() {
  const { t } = useT();
  const access = useAgreementAccess();
  const moduleAccess = useModuleAccess();
  const row = (a: AgreementListItem) => agreementRowActions(moduleAccess, !!a.archivedAt);
  const list = useLaborAgreements(access.canView);
  const templates = useAgreementTemplates(access.canEdit);
  const { createFromTemplate, archive } = useAgreementMutations();
  const [templateKey, setTemplateKey] = useState("");
  const [editing, setEditing] = useState<AgreementListItem | null>(null);
  const [daysOf, setDaysOf] = useState<AgreementListItem | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignId, setAssignId] = useState<string | null>(null);
  const onError = (err: unknown) => toast.error(t(`people.errors.${peopleErrorCode(err)}`));

  if (list.isError)
    return <p className="text-sm text-destructive">{t("laborAgreements.loadError")}</p>;
  if (!list.data) return <div className="h-24 animate-pulse rounded-md bg-muted" />;
  const overview = list.data;
  const active = overview.agreements.filter((a) => !a.archivedAt);

  return (
    <div className="space-y-4">
      {access.canEdit && (
        <Card className="flex flex-col gap-2 p-4 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <Label htmlFor="agr-template">{t("laborAgreements.template.label")}</Label>
            <select
              id="agr-template"
              className={selectClass}
              value={templateKey}
              onChange={(e) => setTemplateKey(e.target.value)}
            >
              <option value="">{t("laborAgreements.template.placeholder")}</option>
              {(templates.data?.templates ?? []).map((tpl) => (
                <option key={tpl.key} value={tpl.key}>
                  {tpl.name}
                  {tpl.needsReview ? ` (${t("laborAgreements.needsReview")})` : ""}
                </option>
              ))}
            </select>
          </div>
          <Button
            type="button"
            disabled={!templateKey || createFromTemplate.isPending}
            onClick={() =>
              createFromTemplate.mutate(templateKey, {
                onSuccess: () => {
                  toast.success(t("laborAgreements.template.created"));
                  setTemplateKey("");
                },
                onError,
              })
            }
          >
            {t("laborAgreements.template.create")}
          </Button>
        </Card>
      )}

      {overview.agreements.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("laborAgreements.onlyLct")}</p>
      ) : (
        <ul className="space-y-3">
          {overview.agreements.map((a) => {
            const total = Object.values(a.counts).reduce((s, n) => s + n, 0);
            return (
              <li key={a.id}>
                <Card className="space-y-2 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{a.name}</span>
                    <Badge variant="outline">{t(`laborAgreements.kind.${a.kind}`)}</Badge>
                    {a.needsReview && (
                      <Badge variant="secondary">{t("laborAgreements.needsReview")}</Badge>
                    )}
                    {a.archivedAt && (
                      <Badge variant="secondary">{t("laborAgreements.archived")}</Badge>
                    )}
                    <span className="ml-auto text-xs text-muted-foreground">
                      {t("laborAgreements.people", { count: total })}
                    </span>
                  </div>
                  {a.needsReview && (
                    <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 [overflow-wrap:anywhere]">
                      {t("laborAgreements.needsReviewBand")} {a.sources.join(", ")}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {ORIGINS.filter((o) => a.counts[o] > 0)
                      .map((o) => `${a.counts[o]} ${t(`laborAgreements.counts.${o}`)}`)
                      .join(" · ")}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {/* Readers open them read-only ("Ver"); only absences:edit saves. */}
                    <Button size="sm" variant="outline" onClick={() => setEditing(a)}>
                      {t(
                        row(a).rules === "edit"
                          ? "laborAgreements.actions.edit"
                          : "laborAgreements.actions.view",
                      )}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setDaysOf(a)}>
                      {t(
                        row(a).days === "edit"
                          ? "laborAgreements.actions.days"
                          : "laborAgreements.actions.viewDays",
                      )}
                    </Button>
                    {row(a).assign && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setAssignId(a.id);
                          setAssignOpen(true);
                        }}
                      >
                        {t("laborAgreements.actions.assign")}
                      </Button>
                    )}
                    {row(a).archive && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={archive.isPending}
                        onClick={() =>
                          archive.mutate(
                            { id: a.id, archived: !a.archivedAt },
                            {
                              onSuccess: () =>
                                toast.success(
                                  t(
                                    a.archivedAt
                                      ? "laborAgreements.actions.restoredToast"
                                      : "laborAgreements.actions.archivedToast",
                                  ),
                                ),
                              onError,
                            },
                          )
                        }
                      >
                        {t(
                          a.archivedAt
                            ? "laborAgreements.actions.restore"
                            : "laborAgreements.actions.archive",
                        )}
                      </Button>
                    )}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {active.length > 0 && <DefaultsCard overview={overview} canEdit={access.canEdit} />}

      <AgreementEditor
        agreement={editing}
        canEdit={access.canEdit}
        onClose={() => setEditing(null)}
      />
      <AgreementDaysEditor
        agreement={daysOf}
        canEdit={access.canEdit}
        onClose={() => setDaysOf(null)}
      />
      {access.canAssign && (
        <AssignDialog
          open={assignOpen}
          overview={overview}
          initialAgreementId={assignId}
          onClose={() => setAssignOpen(false)}
        />
      )}
    </div>
  );
}

function DefaultsCard({ overview, canEdit }: { overview: AgreementsOverview; canEdit: boolean }) {
  const { t } = useT();
  const { setDefault } = useAgreementMutations();
  const active = overview.agreements.filter((a) => !a.archivedAt);
  const current = (scope: "organization" | "department" | "location", id: string | null) =>
    overview.defaults.find(
      (d) =>
        d.scope === scope &&
        (scope === "organization" ||
          (scope === "department" ? d.departmentId : d.locationId) === id),
    )?.agreementId ?? "";
  const change = (
    scope: "organization" | "department" | "location",
    targetId: string | null,
    value: string,
  ) =>
    setDefault.mutate(
      { scope, targetId, agreementId: value || null },
      {
        onSuccess: () => toast.success(t("laborAgreements.defaults.saved")),
        onError: (err) => toast.error(t(`people.errors.${peopleErrorCode(err)}`)),
      },
    );
  const picker = (
    id: string,
    scope: "organization" | "department" | "location",
    targetId: string | null,
    label: string,
  ) => (
    <div key={id} className="grid grid-cols-1 items-center gap-1 sm:grid-cols-[1fr_16rem]">
      <Label htmlFor={id} className="text-sm font-normal">
        {label}
      </Label>
      <select
        id={id}
        className={selectClass}
        value={current(scope, targetId)}
        disabled={!canEdit || setDefault.isPending}
        onChange={(e) => change(scope, targetId, e.target.value)}
      >
        <option value="">{t("laborAgreements.defaults.none")}</option>
        {active.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
    </div>
  );
  return (
    <Card className="space-y-3 p-4">
      <h4 className="font-semibold">{t("laborAgreements.defaults.title")}</h4>
      {picker("agr-def-org", "organization", null, t("laborAgreements.defaults.organization"))}
      {overview.departments.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">{t("laborAgreements.defaults.byDepartment")}</p>
          <p className="text-xs text-muted-foreground">
            {t("laborAgreements.defaults.departmentNote")}
          </p>
          {overview.departments.map((d) => picker(`agr-def-d-${d.id}`, "department", d.id, d.name))}
        </div>
      )}
      {overview.locations.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">{t("laborAgreements.defaults.byLocation")}</p>
          {overview.locations.map((l) => picker(`agr-def-l-${l.id}`, "location", l.id, l.name))}
        </div>
      )}
    </Card>
  );
}
