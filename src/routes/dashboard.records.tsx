import { createFileRoute } from "@tanstack/react-router";
import { toCsv } from "@/lib/csv";
import { humaHead } from "@/lib/page-head";
import { PageTitle } from "@/components/page-title";
import { useEffect, useMemo, useState, Fragment } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Search,
  Eye,
  Download,
  FolderOpen,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  Plus,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  UploadCloud,
  Pencil,
} from "lucide-react";
import { NewHireWizard, PendingDrafts } from "@/components/new-hire-wizard";
import { EmployeeEditDialog } from "@/components/employee-edit-dialog";
import type { PayrollPerson } from "@/lib/people/model";
import {
  useActiveOrg,
  useEmployeeDetail,
  useModuleAccess,
  usePayrollModel,
} from "@/lib/people/hooks";
import { parseFileNumber } from "@/lib/people/mapping";
import { peopleErrorCode } from "@/lib/people/types";
import { cn } from "@/lib/utils";
import { translate, useT } from "@/lib/i18n";
import { fetchEmployeeFiles } from "@/lib/files/hooks";
import { toast } from "sonner";

import { RecordAbsences } from "@/components/absences/record-absences";
import { RecordDetailFields, toRecordDetail } from "@/components/person/record-fields";
import { RecordDocuments, fileErrorMessage } from "@/components/person/record-documents";
import { UploadWizard } from "@/components/person/upload-wizard";
import { LIFECYCLE_KEY, downloadRecordSheet } from "@/lib/person/record-sheet";
import { RecordProbation } from "@/components/leader-alerts/record-probation";
export const Route = createFileRoute("/dashboard/records")({
  head: () => humaHead(translate("records.meta.title"), translate("records.meta.description")),
  component: RecordsPage,
  validateSearch: (search: Record<string, unknown>) => ({
    person: typeof search.person === "string" ? search.person : undefined,
  }),
});

type EnrichedRecord = {
  /** Employee uuid. */
  id: string;
  /** "LG-0001" */
  fileNumber: string;
  name: string;
  area: string;
  country: string;
  role: string;
  joinedYear: number | null;
  joinedIso: string;
  lifecycle?: PayrollPerson["lifecycle"];
};

type SortKey = "fileNumber" | "name" | "area" | "country" | "role";
type SortDir = "asc" | "desc";

function SortHeader({
  label,
  active,
  dir,
  onClick,
}: {
  label: string;
  active: boolean;
  dir: SortDir;
  onClick: () => void;
}) {
  const Icon = !active ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1 text-left font-semibold transition-colors",
        active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
      <Icon className="h-3.5 w-3.5" />
    </button>
  );
}

function RecordDetailPanel({
  r,
  canUpload,
  canCreateFolder,
  canEdit,
}: {
  r: EnrichedRecord;
  canUpload: boolean;
  canCreateFolder: boolean;
  canEdit: boolean;
}) {
  const { t } = useT();
  const detail = useEmployeeDetail(r.id);
  const d = useMemo(() => (detail.data ? toRecordDetail(detail.data) : null), [detail.data]);
  const [editOpen, setEditOpen] = useState(false);
  return (
    <div className="space-y-6 p-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {t("records.detail.eyebrow")}
        </p>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xl font-bold">{r.name}</h3>
          {canEdit && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => setEditOpen(true)}
            >
              <Pencil className="h-3.5 w-3.5" /> {t("employeeEdit.action")}
            </Button>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          {r.role} · {r.area} · {t("records.detail.fileNumberShort", { fileNumber: r.fileNumber })}
        </p>
        {canEdit && (
          <EmployeeEditDialog employeeId={r.id} open={editOpen} onOpenChange={setEditOpen} />
        )}
      </div>

      {detail.data?.sensitiveUnavailable && (
        <p role="status" className="text-xs text-muted-foreground">
          {t("records.detail.sensitiveUnavailable")}
        </p>
      )}
      {d ? (
        <RecordDetailFields name={r.name} d={d} />
      ) : detail.error ? (
        <p role="alert" className="text-sm text-destructive">
          {t(`people.errors.${peopleErrorCode(detail.error)}`)}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground" aria-busy="true">
          {t("people.loading")}
        </p>
      )}

      <div className="h-px bg-border" />

      <RecordDocuments
        employeeId={r.id}
        personName={r.name}
        canUpload={canUpload}
        canCreateFolder={canCreateFolder}
      />

      <RecordProbation employeeId={r.id} />

      <RecordAbsences employeeId={r.id} name={r.name} />
    </div>
  );
}

const COLLATOR = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** Lowercase without diacritics, so searching "jose" finds "José". */
function foldText(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Records per page: with hundreds of people, showing everything at once made the page very heavy. */
const PAGE_SIZE = 25;

function RecordsPage() {
  const { t } = useT();
  const access = useModuleAccess();
  if (access.records === "none") {
    return (
      <div className="space-y-8">
        <div>
          <PageTitle>{t("records.page.title")}</PageTitle>
          <p className="text-sm text-muted-foreground">{t("records.page.subtitle")}</p>
        </div>
        <Card className="p-6 text-center text-sm text-muted-foreground">
          {t("shell.noModuleAccess", { module: t("shell.nav.records") })}
        </Card>
      </div>
    );
  }
  return (
    <RecordsList
      canEditRecords={access.records === "edit"}
      canHire={access.records === "edit" || access.payroll === "edit"}
      // Same rule as uploadEmployeeFileFn: records:edit or payroll:edit (this page needs records:view).
      canUpload={access.records === "edit" || access.payroll === "edit"}
    />
  );
}

function RecordsList({
  canEditRecords,
  canHire,
  canUpload,
}: {
  canEditRecords: boolean;
  canHire: boolean;
  canUpload: boolean;
}) {
  const { t } = useT();
  const { orgId } = useActiveOrg();
  const queryClient = useQueryClient();
  const [sheetFor, setSheetFor] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [q, setQ] = useState("");
  const [area, setArea] = useState("all");
  const [country, setCountry] = useState("all");
  const [year, setYear] = useState("all");
  const [sortKey, setSortKey] = useState<SortKey>("fileNumber");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [uploadFor, setUploadFor] = useState<EnrichedRecord | null>(null);
  const [editFor, setEditFor] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const model = usePayrollModel();
  const allRecords = useMemo<EnrichedRecord[]>(
    () =>
      model.all.map((p) => ({
        id: p.id,
        fileNumber: p.fileNumber,
        name: p.name || t("records.table.unnamed"),
        area: p.dept || "—",
        country: p.country || "—",
        role: p.role || "—",
        joinedIso: p.joined ?? "",
        joinedYear: p.joined ? Number(String(p.joined).slice(0, 4)) : null,
        lifecycle: p.lifecycle,
      })),
    [model.all, t],
  );
  // New links pass the employee uuid; old links may still carry a file number or a name.
  const { person: targetPerson } = Route.useSearch();
  useEffect(() => {
    if (!targetPerson) return;
    const person =
      allRecords.find((r) => r.id === targetPerson) ??
      allRecords.find((r) => r.fileNumber === targetPerson) ??
      allRecords.find((r) => r.name === targetPerson);
    if (person) {
      setQ(person.name);
      setArea("all");
      setCountry("all");
      setYear("all");
      setExpanded(person.id);
    }
  }, [targetPerson, allRecords]);

  const areas = useMemo(
    () => Array.from(new Set(allRecords.map((r) => r.area))).sort(COLLATOR.compare),
    [allRecords],
  );
  const countries = useMemo(
    () => Array.from(new Set(allRecords.map((r) => r.country))).sort(COLLATOR.compare),
    [allRecords],
  );
  const years = useMemo(
    () =>
      Array.from(
        new Set(allRecords.map((r) => r.joinedYear).filter((y): y is number => y !== null)),
      ).sort((a, b) => b - a),
    [allRecords],
  );

  const rows = useMemo(() => {
    const needle = foldText(q.trim());
    const filtered = allRecords.filter((r) => {
      const okQ =
        !needle ||
        foldText([r.fileNumber, r.name, r.role, r.area, r.country].join(" ")).includes(needle);
      const okA = area === "all" || r.area === area;
      const okC = country === "all" || r.country === country;
      const okY = year === "all" || String(r.joinedYear) === year;
      return okQ && okA && okC && okY;
    });
    const sorted = [...filtered].sort((a, b) => {
      if (sortKey === "fileNumber") {
        // Numeric, so LG-10000 sorts after LG-9999.
        const diff = (parseFileNumber(a.fileNumber) ?? 0) - (parseFileNumber(b.fileNumber) ?? 0);
        return sortDir === "asc" ? diff : -diff;
      }
      // Locale-aware, so "Álvarez" sorts with the A's instead of after "Zapata".
      const diff = COLLATOR.compare(String(a[sortKey] ?? ""), String(b[sortKey] ?? ""));
      return sortDir === "asc" ? diff : -diff;
    });
    return sorted;
  }, [q, area, country, year, sortKey, sortDir, allRecords]);

  // When the search, filters or sort change, go back to the first page.
  useEffect(() => {
    setPage(0);
  }, [q, area, country, year, sortKey, sortDir]);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = rows.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const toggleSort = (k: SortKey) => {
    if (sortKey === k) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(k);
      setSortDir("asc");
    }
  };

  /** Record sheet with the current file list (read on click, through the query cache). */
  const downloadSheet = async (r: EnrichedRecord) => {
    if (sheetFor) return;
    setSheetFor(r.id);
    try {
      const { files } = await fetchEmployeeFiles(queryClient, orgId, r.id);
      downloadRecordSheet(r, files);
    } catch (error) {
      toast.error(fileErrorMessage(error, t));
    } finally {
      setSheetFor(null);
    }
  };

  const exportCsv = () => {
    const header = [
      t("records.csv.fileNumber"),
      t("records.csv.name"),
      t("records.csv.area"),
      t("records.csv.country"),
      t("records.csv.role"),
      t("records.csv.joinedYear"),
    ];
    const body = rows.map((r) => [
      r.fileNumber,
      r.name,
      r.area,
      r.country,
      r.role,
      r.joinedYear ?? "",
    ]);
    // Names and areas are user-entered: toCsv neutralizes spreadsheet formulas.
    const csv = toCsv([header, ...body]);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = t("records.csv.fileName");
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-8">
      {canHire && <NewHireWizard open={wizardOpen} onOpenChange={setWizardOpen} />}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <PageTitle>{t("records.page.title")}</PageTitle>
          <p className="text-sm text-muted-foreground">{t("records.page.subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary" className="rounded-full gap-1.5">
            <FolderOpen className="h-3 w-3" />{" "}
            {t("records.page.count", { count: allRecords.length })}
          </Badge>
          {canHire && (
            <Button className="gap-1.5 uppercase font-semibold" onClick={() => setWizardOpen(true)}>
              <Plus className="h-4 w-4" /> {t("records.page.createRecord")}
            </Button>
          )}
        </div>
      </div>

      {canHire && <PendingDrafts />}

      <Card className="flex flex-wrap items-center gap-3 p-4">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("records.filters.searchPlaceholder")}
            className="pl-9"
          />
        </div>
        <Select value={area} onValueChange={setArea}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder={t("records.filters.area")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("records.filters.allAreas")}</SelectItem>
            {areas.map((a) => (
              <SelectItem key={a} value={a}>
                {a}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={year} onValueChange={setYear}>
          <SelectTrigger className="w-[170px]">
            <SelectValue placeholder={t("records.filters.joinedYear")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("records.filters.allYears")}</SelectItem>
            {years.map((y) => (
              <SelectItem key={y} value={String(y)}>
                {y}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={country} onValueChange={setCountry}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder={t("records.filters.country")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("records.filters.allCountries")}</SelectItem>
            {countries.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" onClick={exportCsv} className="gap-1.5">
          <Download className="h-4 w-4" /> {t("records.filters.downloadCsv")}
        </Button>
      </Card>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10"></TableHead>
              <TableHead>
                <SortHeader
                  label={t("records.table.fileNumber")}
                  active={sortKey === "fileNumber"}
                  dir={sortDir}
                  onClick={() => toggleSort("fileNumber")}
                />
              </TableHead>
              <TableHead>
                <SortHeader
                  label={t("records.table.name")}
                  active={sortKey === "name"}
                  dir={sortDir}
                  onClick={() => toggleSort("name")}
                />
              </TableHead>
              <TableHead>
                <SortHeader
                  label={t("records.table.area")}
                  active={sortKey === "area"}
                  dir={sortDir}
                  onClick={() => toggleSort("area")}
                />
              </TableHead>
              <TableHead>
                <SortHeader
                  label={t("records.table.country")}
                  active={sortKey === "country"}
                  dir={sortDir}
                  onClick={() => toggleSort("country")}
                />
              </TableHead>
              <TableHead>
                <SortHeader
                  label={t("records.table.role")}
                  active={sortKey === "role"}
                  dir={sortDir}
                  onClick={() => toggleSort("role")}
                />
              </TableHead>
              <TableHead>{t("records.table.status")}</TableHead>
              <TableHead className="text-right">{t("records.table.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageRows.map((r) => {
              const isOpen = expanded === r.id;
              return (
                <Fragment key={r.id}>
                  <TableRow>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => setExpanded(isOpen ? null : r.id)}
                        aria-expanded={isOpen}
                        aria-label={
                          isOpen ? t("records.table.collapse") : t("records.table.expand")
                        }
                      >
                        {isOpen ? (
                          <ChevronUp className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </Button>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{r.fileNumber}</TableCell>
                    <TableCell className="font-medium">{r.name}</TableCell>
                    <TableCell>{r.area}</TableCell>
                    <TableCell>{r.country}</TableCell>
                    <TableCell>{r.role}</TableCell>
                    <TableCell>
                      {r.lifecycle && (
                        <Badge
                          variant={r.lifecycle === "Activo" ? "secondary" : "outline"}
                          className={cn(
                            "whitespace-nowrap",
                            r.lifecycle === "En proceso de baja" &&
                              "bg-warning/20 text-warning-foreground",
                            r.lifecycle === "Baja" && "text-muted-foreground",
                          )}
                        >
                          {t(LIFECYCLE_KEY[r.lifecycle])}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {canUpload && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="gap-1.5"
                            onClick={() => setEditFor(r.id)}
                          >
                            <Pencil className="h-3.5 w-3.5" /> {t("employeeEdit.action")}
                          </Button>
                        )}
                        {canUpload && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="gap-1.5"
                            onClick={() => setUploadFor(r)}
                          >
                            <UploadCloud className="h-3.5 w-3.5" /> {t("records.table.uploadFile")}
                          </Button>
                        )}
                        <Button
                          variant={isOpen ? "default" : "outline"}
                          size="sm"
                          className="gap-1.5"
                          onClick={() => setExpanded(isOpen ? null : r.id)}
                        >
                          <Eye className="h-3.5 w-3.5" />{" "}
                          {isOpen ? t("records.table.close") : t("records.table.view")}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1.5"
                          title={t("records.table.downloadSheetTitle")}
                          disabled={sheetFor !== null}
                          aria-busy={sheetFor === r.id}
                          onClick={() => downloadSheet(r)}
                        >
                          <Download className="h-3.5 w-3.5" /> {t("records.table.download")}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                  {isOpen && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={8} className="bg-muted/20 p-0">
                        <RecordDetailPanel
                          r={r}
                          canUpload={canUpload}
                          canCreateFolder={canEditRecords}
                          canEdit={canUpload}
                        />
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-sm text-muted-foreground">
                  {allRecords.length === 0 ? t("people.empty") : t("records.table.noResults")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        {rows.length > PAGE_SIZE && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-sm">
            <span className="text-muted-foreground">
              {t("records.table.rangeOf", {
                from: safePage * PAGE_SIZE + 1,
                to: Math.min((safePage + 1) * PAGE_SIZE, rows.length),
                total: rows.length,
              })}
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                className="gap-1"
                disabled={safePage === 0}
                onClick={() => setPage(safePage - 1)}
              >
                <ChevronLeft className="h-4 w-4" /> {t("records.table.previous")}
              </Button>
              <span className="px-2 tabular-nums">
                {t("records.table.pageOf", { page: safePage + 1, pages: pageCount })}
              </span>
              <Button
                variant="outline"
                size="sm"
                className="gap-1"
                disabled={safePage >= pageCount - 1}
                onClick={() => setPage(safePage + 1)}
              >
                {t("records.table.next")} <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {canUpload && uploadFor && (
        <UploadWizard
          open={!!uploadFor}
          onOpenChange={(v) => {
            if (!v) setUploadFor(null);
          }}
          personId={uploadFor.id}
          personName={uploadFor.name}
        />
      )}
      {canUpload && editFor && (
        <EmployeeEditDialog
          employeeId={editFor}
          open={!!editFor}
          onOpenChange={(v) => {
            if (!v) setEditFor(null);
          }}
        />
      )}
    </div>
  );
}
