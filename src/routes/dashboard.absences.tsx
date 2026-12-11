import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { humaHead } from "@/lib/page-head";
import { translate, useT } from "@/lib/i18n";
import { PageTitle } from "@/components/page-title";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { HrRequestsTab } from "@/components/absence-requests/hr-requests-tab";
import { CoverageHeatmap } from "@/components/coverage/coverage-heatmap";
import { AbsenceDialog } from "@/components/absences/absence-dialog";
import { AbsenceList } from "@/components/absences/absence-list";
import { BalanceTable } from "@/components/absences/balances";
import { absenceTypeLabel, NativeSelect } from "@/components/absences/shared";
import {
  useAbsenceAccess,
  useAbsenceTypes,
  useAbsences,
  useDebounced,
  useVacationBalances,
} from "@/lib/absences/hooks";
import {
  absenceTypesQueryOptions,
  absencesQueryOptions,
  vacationBalancesQueryOptions,
} from "@/lib/absences/queries";
import type { Absence } from "@/lib/absences/types";
import { accessQueryOptions, rosterQueryOptions } from "@/lib/people/queries";
import { useActiveOrg, useOrgCatalog, useOrgToday } from "@/lib/people/hooks";
import { DEFAULT_TIMEZONE, addDays, orgToday } from "@/lib/org-today";
import { ModuleSettingsButton } from "@/components/settings/module-settings-button";
import { parseAbsencesSearch, withRequest, type AbsencesTab } from "@/lib/absences/search";

function monthRange(today: string) {
  const from = `${today.slice(0, 7)}-01`;
  const next = new Date(`${from}T12:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return { from, to: addDays(next.toISOString().slice(0, 10), -1) };
}

export const Route = createFileRoute("/dashboard/absences")({
  head: () => humaHead(translate("absences.meta.title"), translate("absences.meta.description")),
  validateSearch: parseAbsencesSearch,
  // Types, this month's absences and this year's balances dehydrated after SSR (absences:view).
  loader: async ({ context }) => {
    if (typeof window !== "undefined") return;
    const orgId = context.session.activeOrganizationId;
    if (!orgId) return;
    const { access } = await context.queryClient.ensureQueryData(accessQueryOptions(orgId));
    if (access.absences === "none") return;
    const membership = context.session.memberships.find((m) => m.organizationId === orgId);
    const today = orgToday(membership?.organizationTimezone || DEFAULT_TIMEZONE);
    const { from, to } = monthRange(today);
    await Promise.all([
      context.queryClient.prefetchQuery(absenceTypesQueryOptions(orgId)),
      context.queryClient.prefetchQuery(absencesQueryOptions(orgId, from, to)),
      context.queryClient.prefetchQuery(
        vacationBalancesQueryOptions(orgId, Number(today.slice(0, 4))),
      ),
    ]);
  },
  component: AbsencesPage,
});

function AbsencesPage() {
  const { t } = useT();
  const { tab, request } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { canView, canWrite, canManageTypes } = useAbsenceAccess();
  const today = useOrgToday();
  const initial = monthRange(today);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [department, setDepartment] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [search, setSearch] = useState("");
  const [showCancelled, setShowCancelled] = useState(false);
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  // Free text while typing (a controlled number input would snap back on "202").
  const [yearText, setYearText] = useState(today.slice(0, 4));
  const yearValid = /^\d{4}$/.test(yearText) && +yearText >= 2000 && +yearText <= 2100;
  const [dialog, setDialog] = useState<{ open: boolean; absence: Absence | null }>({
    open: false,
    absence: null,
  });

  const { orgId } = useActiveOrg();
  const catalog = useOrgCatalog();
  const roster = useQuery({ ...rosterQueryOptions(orgId), enabled: canView });
  const types = useAbsenceTypes(canView);
  const validRange = from <= to;
  const absences = useAbsences(from, to, undefined, canView && validRange);
  const [balancePage, setBalancePage] = useState(0);
  const balanceSearch = useDebounced(search.trim(), 300);
  const balances = useVacationBalances(year, undefined, canView, {
    page: balancePage,
    departmentId: department || null,
    search: balanceSearch,
  });
  useEffect(() => setBalancePage(0), [year, department, balanceSearch]);

  const employees = useMemo(
    () =>
      (roster.data?.rows ?? [])
        .filter((r) => r.stage !== "exited")
        .map((r) => ({ id: r.id, name: r.fullName }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [roster.data],
  );

  const rows = useMemo(() => {
    const q = search.trim().toLocaleLowerCase();
    return (absences.data?.absences ?? []).filter(
      (a) =>
        (showCancelled || !a.cancelled) &&
        (!department || a.departmentId === department) &&
        (!typeFilter || a.typeId === typeFilter) &&
        (!q || a.employeeName.toLocaleLowerCase().includes(q)),
    );
  }, [absences.data, search, showCancelled, department, typeFilter]);

  // Filtered and paged by the server (50 people per page, Workers subrequest budget).
  const balanceRows = useMemo(
    () => (balances.data?.balances ?? []).map((b) => ({ person: b, period: b.period })),
    [balances.data],
  );
  const balancePages = Math.max(
    1,
    Math.ceil((balances.data?.total ?? 0) / (balances.data?.pageSize ?? 50)),
  );

  if (!canView) {
    return (
      <div className="space-y-4">
        <PageTitle>{t("absences.title")}</PageTitle>
        <p className="text-sm text-muted-foreground">{t("absences.noAccess")}</p>
      </div>
    );
  }

  const typeList = types.data?.types ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <PageTitle>{t("absences.title")}</PageTitle>
          <p className="mt-3 text-sm text-muted-foreground">{t("absences.subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ModuleSettingsButton group="absences" />
          {canWrite && (
            <Button type="button" onClick={() => setDialog({ open: true, absence: null })}>
              <Plus className="mr-1 h-4 w-4" aria-hidden />
              {t("absences.list.new")}
            </Button>
          )}
        </div>
      </div>

      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="abs-search">{t("absences.filters.search")}</Label>
            <Input id="abs-search" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="abs-dept">{t("absences.filters.department")}</Label>
            <NativeSelect
              id="abs-dept"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            >
              <option value="">{t("absences.filters.allDepartments")}</option>
              {catalog.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>
      </Card>

      <Tabs
        value={tab ?? "list"}
        onValueChange={(next) =>
          void navigate({
            search: { tab: next === "list" ? undefined : (next as AbsencesTab) },
            replace: true,
          })
        }
      >
        <TabsList>
          <TabsTrigger value="list">{t("absences.tabs.list")}</TabsTrigger>
          <TabsTrigger value="balances">{t("absences.tabs.balances")}</TabsTrigger>
          <TabsTrigger value="coverage">{t("coverage.view")}</TabsTrigger>
          <TabsTrigger value="requests">{t("absenceRequestsHr.tab")}</TabsTrigger>
        </TabsList>
        <TabsContent value="list" className="mt-4">
          <Card className="space-y-4 p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="abs-from">{t("absences.filters.from")}</Label>
                <Input
                  id="abs-from"
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="abs-to">{t("absences.filters.to")}</Label>
                <Input
                  id="abs-to"
                  type="date"
                  min={from}
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="abs-type">{t("absences.filters.type")}</Label>
                <NativeSelect
                  id="abs-type"
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                >
                  <option value="">{t("absences.filters.allTypes")}</option>
                  {typeList.map((ty) => (
                    <option key={ty.id} value={ty.id}>
                      {absenceTypeLabel(t, ty)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="flex items-end gap-2 pb-2">
                <Switch
                  id="abs-cancelled"
                  checked={showCancelled}
                  onCheckedChange={setShowCancelled}
                />
                <Label htmlFor="abs-cancelled">{t("absences.filters.showCancelled")}</Label>
              </div>
            </div>
            {!validRange ? (
              <p role="alert" className="text-sm text-destructive">
                {t("absences.form.invalidRange")}
              </p>
            ) : absences.isLoading ? (
              <p className="text-sm text-muted-foreground">{t("absences.loading")}</p>
            ) : absences.isError ? (
              <p role="alert" className="text-sm text-destructive">
                {t("absences.list.loadError")}
              </p>
            ) : (
              <AbsenceList
                absences={rows}
                emptyText={
                  rows.length === 0 && (absences.data?.absences.length ?? 0) > 0
                    ? t("absences.list.emptyFiltered")
                    : undefined
                }
                types={typeList}
                onEdit={(absence) => setDialog({ open: true, absence })}
              />
            )}
          </Card>
        </TabsContent>
        <TabsContent value="balances" className="mt-4">
          <Card className="space-y-4 p-4">
            <div className="max-w-[10rem] space-y-1.5">
              <Label htmlFor="abs-year">{t("absences.balances.year")}</Label>
              <Input
                id="abs-year"
                type="number"
                min={2000}
                max={2100}
                value={yearText}
                aria-invalid={!yearValid}
                aria-describedby={yearValid ? undefined : "abs-year-error"}
                onChange={(e) => {
                  setYearText(e.target.value);
                  const n = Number(e.target.value);
                  if (/^\d{4}$/.test(e.target.value) && n >= 2000 && n <= 2100) setYear(n);
                }}
              />
              {!yearValid && (
                <p id="abs-year-error" className="text-xs text-destructive">
                  {t("absences.balances.yearInvalid")}
                </p>
              )}
            </div>
            {balances.isLoading ? (
              <p className="text-sm text-muted-foreground">{t("absences.loading")}</p>
            ) : balances.isError ? (
              <p role="alert" className="text-sm text-destructive">
                {t("absences.balances.loadError")}
              </p>
            ) : (
              <>
                <BalanceTable
                  rows={balanceRows}
                  adjustments={balances.data?.adjustments ?? []}
                  ledgerStartYear={balances.data?.ledgerStartYear}
                  ledgerSpan={balances.data?.ledgerSpan}
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="text-muted-foreground">
                    {t("absences.ledger.total", { count: balances.data?.total ?? 0 })}
                  </span>
                  {balancePages > 1 && (
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={balancePage === 0 || balances.isFetching}
                        onClick={() => setBalancePage((p) => Math.max(0, p - 1))}
                      >
                        {t("absences.ledger.prev")}
                      </Button>
                      <span>
                        {t("absences.ledger.page", { page: balancePage + 1, pages: balancePages })}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={balancePage + 1 >= balancePages || balances.isFetching}
                        onClick={() => setBalancePage((p) => p + 1)}
                      >
                        {t("absences.ledger.next")}
                      </Button>
                    </div>
                  )}
                </div>
              </>
            )}
          </Card>
        </TabsContent>
        <TabsContent value="coverage" className="mt-4">
          <CoverageHeatmap
            departments={catalog.departments}
            locations={catalog.locations}
            initialMonth={{ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1 }}
            today={today}
          />
        </TabsContent>
        <TabsContent value="requests" className="mt-4">
          <HrRequestsTab
            orgId={orgId}
            canEdit={canManageTypes}
            types={typeList}
            departments={catalog.departments}
            employees={employees}
            openId={request}
            onOpenChange={(id) =>
              void navigate({ search: (prev) => withRequest(prev, id), replace: true })
            }
          />
        </TabsContent>
      </Tabs>

      <AbsenceDialog
        open={dialog.open}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        absence={dialog.absence}
        employees={employees}
        types={typeList}
        defaultDate={today}
      />
    </div>
  );
}
