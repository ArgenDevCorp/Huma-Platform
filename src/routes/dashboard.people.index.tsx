import { useEffect, useState } from "react";
import { BulkInviteButton } from "@/components/portal/bulk-invite-dialog";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Download, Plus, RotateCcw, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PageTitle } from "@/components/page-title";
import { NewHireWizard, PendingDrafts } from "@/components/new-hire-wizard";
import { EmployeeEditDialog } from "@/components/employee-edit-dialog";
import {
  LifecycleActionDialog,
  type LifecycleTarget,
} from "@/components/person/lifecycle-action-dialog";
import { UploadWizard } from "@/components/person/upload-wizard";
import { useRecordSheet } from "@/components/person/use-record-sheet";
import { PeopleFilters } from "@/components/people-list/people-filters";
import { PeopleKpis } from "@/components/people-list/people-kpis";
import { PeopleTable } from "@/components/people-list/people-table";
import { RowActions } from "@/components/people-list/row-actions";
import { toCsv } from "@/lib/csv";
import { downloadBlob } from "@/lib/file-store";
import { translate, useT } from "@/lib/i18n";
import { humaHead } from "@/lib/page-head";
import { exportPeopleFn } from "@/lib/people.functions";
import { useActiveOrg, useModuleAccess, usePayrollModel, usePeoplePage } from "@/lib/people/hooks";
import { canCancelHire, lifecycleActionFor } from "@/lib/people/lifecycle-actions";
import { CancelHireDialog, type CancelHireTarget } from "@/components/person/cancel-hire-dialog";
import { cellText } from "@/lib/people/list-cells";
import { peopleColumns } from "@/lib/people/list-columns";
import {
  PEOPLE_PAGE_SIZE,
  defaultSort,
  parsePeopleSearch,
  rememberPeopleSearch,
  sessionSearchStorage,
  toPeoplePageInput,
  toPeopleQuery,
  type PeopleSearch,
  type PeopleSortKey,
} from "@/lib/people/list-search";
import { deriveLifecycle } from "@/lib/people/model";
import { accessQueryOptions, peoplePageQueryOptions } from "@/lib/people/queries";
import { PEOPLE_VIEWS } from "@/lib/people/schemas";
import { peopleErrorCode, type RosterRow } from "@/lib/people/types";
import { peopleVisibility } from "@/lib/people/visibility";
import { cn } from "@/lib/utils";
import { ModuleSettingsButton } from "@/components/settings/module-settings-button";

export const Route = createFileRoute("/dashboard/people/")({
  validateSearch: (search: Record<string, unknown>): PeopleSearch => parsePeopleSearch(search),
  loaderDeps: ({ search }) => search,
  // First page of the requested view, dehydrated after SSR (skipped without access).
  loader: async ({ context, deps }) => {
    const orgId = context.session.activeOrganizationId;
    if (!orgId) return;
    const { access } = await context.queryClient.ensureQueryData(accessQueryOptions(orgId));
    const v = peopleVisibility(access);
    if (v.list)
      await context.queryClient.prefetchQuery(
        peoplePageQueryOptions(orgId, toPeoplePageInput(deps, v.exitDetails)),
      );
  },
  head: () =>
    humaHead(translate("peopleList.meta.title"), translate("peopleList.meta.description")),
  component: PeoplePage,
});

function PeoplePage() {
  const { t } = useT();
  const access = useModuleAccess();
  if (!peopleVisibility(access).list) {
    return (
      <div className="space-y-6">
        <PageTitle>{t("peopleList.title")}</PageTitle>
        <Card className="p-8 text-center text-muted-foreground">
          {t("shell.noModuleAccess", { module: t("shell.nav.people") })}
        </Card>
      </div>
    );
  }
  return <PeopleList />;
}

function PeopleList() {
  const { t } = useT();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { orgId } = useActiveOrg();
  // PL-12: the person page's "Volver" comes back to this exact list.
  useEffect(() => rememberPeopleSearch(sessionSearchStorage(), orgId, search), [orgId, search]);
  const access = useModuleAccess();
  const v = peopleVisibility(access);
  const model = usePayrollModel();
  const today = model.today;
  const rosterRows = model.rows;
  const pageQuery = usePeoplePage(toPeoplePageInput(search, v.exitDetails));
  const columns = peopleColumns(search.view, v);
  const sort = search.sort
    ? { key: search.sort, asc: search.dir !== "desc" }
    : defaultSort(search.view);
  const canEdit = access.records === "edit" || access.payroll === "edit";
  const canHire = canEdit;
  const canUpload = v.files && canEdit;
  const [wizard, setWizard] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [uploadFor, setUploadFor] = useState<RosterRow | null>(null);
  const [target, setTarget] = useState<LifecycleTarget | null>(null);
  const [cancelHireFor, setCancelHireFor] = useState<CancelHireTarget | null>(null);
  const [exporting, setExporting] = useState(false);
  const sheet = useRecordSheet(today);

  const go = (patch: Partial<PeopleSearch>, replace = false) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch }), replace });

  // Search box: URL updated 300 ms after the last key, without filling the history.
  const [text, setText] = useState(search.q);
  useEffect(() => setText(search.q), [search.q]);
  useEffect(() => {
    if (text === search.q) return;
    const id = setTimeout(() => go({ q: text.slice(0, 100), page: 1 }, true), 300);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  // Past the last page (by URL or because an action shrank the view): go to the last one.
  const total = pageQuery.data?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / PEOPLE_PAGE_SIZE));
  useEffect(() => {
    if (pageQuery.data && !pageQuery.isPlaceholderData && search.page > lastPage)
      go({ page: lastPage }, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageQuery.data, pageQuery.isPlaceholderData, search.page, lastPage]);

  const onSort = (key: PeopleSortKey) =>
    go({ sort: key, dir: sort.key === key && sort.asc ? "desc" : "asc", page: 1 });

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { rows } = await exportPeopleFn({ data: toPeopleQuery(search, v.exitDetails) });
      const ctx = { t, locale: t("payroll.locale"), today };
      const text = toCsv([
        columns.map((c) => t(c.labelKey)),
        ...rows.map((r) => columns.map((c) => cellText(r, c.key, ctx))),
      ]);
      downloadBlob(
        new Blob([String.fromCharCode(0xfeff), text], { type: "text/csv;charset=utf-8" }),
        t("peopleList.csv.fileName", { view: search.view }),
      );
    } catch (e) {
      toast.error(t(`people.errors.${peopleErrorCode(e)}`));
    } finally {
      setExporting(false);
    }
  };

  const rows = pageQuery.data?.rows ?? [];
  const hasFilters =
    search.q.trim() !== "" ||
    (
      [
        "dept",
        "position",
        "country",
        "modality",
        "joinedYear",
        "lifecycle",
        "exitType",
        "reason",
      ] as const
    ).some((k) => search[k] !== undefined);
  const footer = pageQuery.isError ? (
    <div className="flex flex-col items-center gap-2">
      <span role="alert">{t(`people.errors.${peopleErrorCode(pageQuery.error)}`)}</span>
      <Button variant="outline" size="sm" onClick={() => void pageQuery.refetch()}>
        <RotateCcw /> {t("peopleList.retry")}
      </Button>
    </div>
  ) : pageQuery.isPending ? (
    <span className="text-muted-foreground" aria-busy="true">
      {t("people.loading")}
    </span>
  ) : hasFilters ? (
    <div className="flex flex-col items-center gap-2">
      <span>{t("peopleList.noResults")}</span>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          setText("");
          void navigate({ search: { view: search.view, q: "", page: 1 } });
        }}
      >
        {t("peopleList.filters.clear")}
      </Button>
    </div>
  ) : (
    <span className="text-muted-foreground">{t(`peopleList.empty.${search.view}`)}</span>
  );
  const showActions = true;

  return (
    <div className="space-y-6">
      {editId && (
        <EmployeeEditDialog
          employeeId={editId}
          open
          onOpenChange={(o) => {
            if (!o) setEditId(null);
          }}
        />
      )}
      {canHire && <NewHireWizard open={wizard} onOpenChange={setWizard} />}
      {uploadFor && (
        <UploadWizard
          open
          onOpenChange={(o) => {
            if (!o) setUploadFor(null);
          }}
          personId={uploadFor.id}
          personName={uploadFor.fullName}
        />
      )}
      <LifecycleActionDialog target={target} onClose={() => setTarget(null)} />
      <CancelHireDialog target={cancelHireFor} onClose={() => setCancelHireFor(null)} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <PageTitle>{t("peopleList.title")}</PageTitle>
          <p className="text-sm text-muted-foreground">{t("peopleList.subtitle")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ModuleSettingsButton group="structure" />
          {/* B14: bulk invitation to the employee portal (records:edit). */}
          {access.records === "edit" && <BulkInviteButton />}
          {canHire && (
            <Button onClick={() => setWizard(true)}>
              <Plus /> {t("payroll.addEmployee")}
            </Button>
          )}
        </div>
      </div>
      <PeopleKpis counts={model.counts} />
      {canHire && <PendingDrafts />}

      <div
        role="tablist"
        aria-label={t("peopleList.title")}
        className="flex gap-1 overflow-x-auto border-b"
      >
        {PEOPLE_VIEWS.map((view) => (
          <button
            key={view}
            type="button"
            role="tab"
            aria-selected={view === search.view}
            onClick={() => {
              setText(search.q);
              // Filters that do not apply to the new view are dropped by parsePeopleSearch.
              void navigate({
                search: (prev) => parsePeopleSearch({ ...prev, view, page: 1, sort: undefined }),
              });
            }}
            className={cn(
              "shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium",
              view === search.view
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t(`peopleList.views.${view}`)}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-start gap-3">
        <div className="relative min-w-[240px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            value={text}
            maxLength={100}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("peopleList.searchPlaceholder")}
            aria-label={t("peopleList.searchLabel")}
          />
        </div>
        <Button variant="outline" onClick={() => void exportCsv()} disabled={exporting}>
          <Download /> {t("peopleList.csv.download")}
        </Button>
      </div>
      <PeopleFilters
        search={search}
        rows={rosterRows}
        today={today}
        exitDetails={v.exitDetails}
        onChange={(patch) => go({ ...patch, page: 1 })}
      />

      <PeopleTable
        columns={columns}
        rows={rows}
        sort={sort}
        onSort={onSort}
        today={today}
        busy={pageQuery.isFetching}
        footer={footer}
        renderActions={
          showActions
            ? (r) => (
                <RowActions
                  row={r}
                  canEdit={canEdit}
                  canUpload={canUpload}
                  canSheet={v.files}
                  action={lifecycleActionFor(
                    {
                      lifecycle: deriveLifecycle(r, today),
                      stage: r.stage,
                      hireCancelled: r.hireCancelled,
                    },
                    access,
                  )}
                  canCancelHire={canCancelHire(r, today, access)}
                  onCancelHire={() =>
                    setCancelHireFor({ id: r.id, name: r.fullName, hireDate: r.hireDate })
                  }
                  onEdit={() => setEditId(r.id)}
                  onUpload={() => setUploadFor(r)}
                  onSheet={() => void sheet.download(r)}
                  onAction={(kind) =>
                    setTarget({
                      kind,
                      person: {
                        id: r.id,
                        name: r.fullName,
                        joined: r.hireDate,
                        personalEmail: r.personalEmail ?? "",
                      },
                    })
                  }
                />
              )
            : null
        }
      />

      {total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>
            {t("peopleList.pagination.summary", {
              from: (search.page - 1) * PEOPLE_PAGE_SIZE + 1,
              to: Math.min(search.page * PEOPLE_PAGE_SIZE, total),
              total,
            })}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={search.page <= 1}
              onClick={() => go({ page: search.page - 1 })}
            >
              <ChevronLeft /> {t("peopleList.pagination.previous")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={search.page >= lastPage}
              onClick={() => go({ page: search.page + 1 })}
            >
              {t("peopleList.pagination.next")} <ChevronRight />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
