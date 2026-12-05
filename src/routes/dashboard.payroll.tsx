import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { PageTitle } from "@/components/page-title";
import { NewHireWizard, PendingDrafts } from "@/components/new-hire-wizard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Card } from "@/components/ui/card";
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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Users,
  UserMinus,
  History,
  TrendingUp,
  Plus,
  Search,
  Download,
  X,
  Rocket,
  UserX,
  Undo2,
  RotateCcw,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Pencil,
} from "lucide-react";
import { exportPayrollFn } from "@/lib/people.functions";
import { PeopleActionError, usePeopleActions } from "@/lib/people/actions";
import { useActiveOrg, useModuleAccess, usePayrollModel, usePayrollPage } from "@/lib/people/hooks";
import { fromLabel, type ExitTypeLabel } from "@/lib/people/mapping";
import { toPayrollPerson, type PayrollPerson } from "@/lib/people/model";
import { accessQueryOptions, payrollPageQueryOptions, peopleKeys } from "@/lib/people/queries";
import type { ExportPayrollInput, PayrollPageInput } from "@/lib/people/schemas";
import { peopleErrorCode } from "@/lib/people/types";
import { toast } from "sonner";
import { EmployeeEditDialog } from "@/components/employee-edit-dialog";
import { translate, useT } from "@/lib/i18n";

type Tab = "current" | "upcoming" | "exits" | "history";
type SortKey = keyof PayrollPerson | "tenure";
type Filter = {
  q: string;
  dept: string;
  role: string;
  country: string;
  modality: string;
  lifecycle: string;
  reason: string;
  exitType: string;
};
type ExitDetails = {
  exitDate: string;
  type: ExitTypeLabel;
  reason: string;
  personalEmail: string;
  rehireable: boolean;
};
type ServerSortKey = NonNullable<ExportPayrollInput["sort"]>["key"];
const EMPTY: Filter = {
  q: "",
  dept: "all",
  role: "all",
  country: "all",
  modality: "all",
  lifecycle: "all",
  reason: "all",
  exitType: "all",
};
const PAGE_SIZE = 10;
const DEFAULT_SORT = { key: "name", asc: true } as const;
// Columns the server can sort by (listPayrollPageFn); the rest have plain headers.
const serverSort: Partial<Record<SortKey, ServerSortKey>> = {
  name: "name",
  role: "position",
  dept: "department",
  country: "country",
  joined: "hireDate",
  exitDate: "exitDate",
  tenure: "tenure",
  modality: "modality",
  birthday: "birthday",
  lead: "lead",
  email: "workEmail",
  personalEmail: "personalEmail",
  exitType: "exitType",
  reason: "reason",
  rehireable: "rehireable",
  lifecycle: "lifecycle",
};
const opt = (v: string) => (v === "all" ? undefined : v);
/** Screen filters (Spanish values) → server query (DB vocabulary). */
function buildQuery(
  tab: Tab,
  f: Filter,
  q: string,
  sort: { key: SortKey; asc: boolean },
): ExportPayrollInput {
  const filters: NonNullable<ExportPayrollInput["filters"]> = {};
  if (opt(f.dept)) filters.departmentName = f.dept;
  if (opt(f.role)) filters.position = f.role;
  if (opt(f.country)) filters.country = f.country;
  if (opt(f.reason)) filters.reason = f.reason;
  const modality = opt(f.modality) && fromLabel.modality(f.modality);
  if (modality) filters.modality = modality;
  const lifecycle = opt(f.lifecycle) && fromLabel.lifecycle(f.lifecycle);
  if (lifecycle) filters.lifecycle = lifecycle;
  const exitType = opt(f.exitType) && fromLabel.exitType(f.exitType);
  if (exitType) filters.exitType = exitType;
  return {
    tab,
    q: q.trim(),
    filters,
    sort: { key: serverSort[sort.key] ?? "name", asc: sort.asc },
  };
}
const pageInput = (query: ExportPayrollInput, page: number): PayrollPageInput => ({
  ...query,
  page,
  pageSize: PAGE_SIZE,
});
const INITIAL_INPUT = pageInput(buildQuery("current", EMPTY, "", DEFAULT_SORT), 1);

export const Route = createFileRoute("/dashboard/payroll")({
  component: Payroll,
  // First page of the default tab, dehydrated after SSR (skipped without payroll access).
  loader: async ({ context }) => {
    const orgId = context.session.activeOrganizationId;
    if (!orgId) return;
    const { access } = await context.queryClient.ensureQueryData(accessQueryOptions(orgId));
    if (access.payroll !== "none")
      await context.queryClient.prefetchQuery(payrollPageQueryOptions(orgId, INITIAL_INPUT));
  },
  head: () => ({
    meta: [
      { title: translate("payroll.meta.title") },
      { name: "description", content: translate("payroll.meta.description") },
      { property: "og:title", content: translate("payroll.meta.title") },
      { property: "og:description", content: translate("payroll.meta.ogDescription") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});
const fmt = (s: string, locale: string) =>
  s
    ? new Intl.DateTimeFormat(locale, {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${s}T00:00:00Z`))
    : "—";
const tenure = (p: PayrollPerson, today: string) =>
  Math.max(0, Math.floor((Date.parse(p.exitDate || today) - Date.parse(p.joined)) / 86400000));
/** Neutralizes spreadsheet formulas in CSV cells. */
const csvSafe = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
const errorCode = (e: unknown) => (e instanceof PeopleActionError ? e.code : peopleErrorCode(e));
const tabs: { id: Tab; labelKey: string }[] = [
  { id: "current", labelKey: "payroll.tabs.current" },
  { id: "upcoming", labelKey: "payroll.tabs.upcoming" },
  { id: "exits", labelKey: "payroll.tabs.exits" },
  { id: "history", labelKey: "payroll.tabs.history" },
];
const reasons = [
  "Mejor oferta externa",
  "Motivos personales",
  "Fin de proyecto",
  "Desempeño",
  "Reestructuración",
  "Otro",
];
// Stored values (Spanish identifiers) -> catalog key used to display them.
const valueKeys: Record<string, string> = {
  Activo: "payroll.lifecycle.active",
  "En proceso de baja": "payroll.lifecycle.leaving",
  Baja: "payroll.lifecycle.exited",
  "Próximo ingreso": "payroll.lifecycle.upcoming",
  Renuncia: "payroll.exitTypes.resignation",
  Desvinculación: "payroll.exitTypes.termination",
  Presencial: "payroll.modality.onsite",
  Híbrido: "payroll.modality.hybrid",
  Remoto: "payroll.modality.remote",
  "Mejor oferta externa": "payroll.reasons.betterOffer",
  "Motivos personales": "payroll.reasons.personal",
  "Fin de proyecto": "payroll.reasons.projectEnd",
  Desempeño: "payroll.reasons.performance",
  Reestructuración: "payroll.reasons.restructuring",
  Otro: "payroll.reasons.other",
};
const dialogTitleKeys = {
  off: "payroll.dialog.title.off",
  cancel: "payroll.dialog.title.cancel",
  react: "payroll.dialog.title.react",
  onb: "payroll.dialog.title.onb",
} as const;
const dialogQuestionKeys = {
  off: "payroll.dialog.question.off",
  cancel: "payroll.dialog.question.cancel",
  react: "payroll.dialog.question.react",
  onb: "payroll.dialog.question.onb",
} as const;
const toastKeys = {
  off: "payroll.toast.off",
  cancel: "payroll.toast.cancel",
  react: "payroll.toast.react",
  onb: "payroll.toast.onb",
} as const;
type ActionKind = keyof typeof toastKeys;
function Mail({ value }: { value: string }) {
  return value ? (
    <a className="text-primary hover:underline" href={`mailto:${value}`}>
      {value}
    </a>
  ) : (
    <>—</>
  );
}
function Payroll() {
  const { t } = useT();
  const access = useModuleAccess();
  if (access.payroll === "none")
    return (
      <div className="space-y-6">
        <PageTitle>{t("payroll.pageTitle")}</PageTitle>
        <Card className="p-8 text-center text-muted-foreground">
          {t("shell.noModuleAccess", { module: t("shell.nav.payroll") })}
        </Card>
      </div>
    );
  return <PayrollPage />;
}
function PayrollPage() {
  const { t, lang } = useT();
  const locale = t("payroll.locale");
  const valueLabel = (v: string) => (valueKeys[v] ? t(valueKeys[v]) : v);
  const model = usePayrollModel();
  const today = model.today;
  const access = useModuleAccess();
  const actions = usePeopleActions();
  const { orgId } = useActiveOrg();
  const queryClient = useQueryClient();
  const canEdit = (m: keyof typeof access) => access[m] === "edit";
  // Same guards as the server functions; the server enforces them anyway.
  const allowed: Record<ActionKind, boolean> = {
    onb: canEdit("payroll") || canEdit("onboarding"),
    off: canEdit("payroll") || canEdit("offboarding"),
    cancel: canEdit("payroll") || canEdit("offboarding"),
    react: canEdit("payroll"),
  };
  const canHire = canEdit("payroll") || canEdit("records");
  const canEditPerson = canHire;
  const showActions = allowed.onb || allowed.off || allowed.react || canEditPerson;
  const [editId, setEditId] = useState<string | null>(null);
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("current");
  const [filters, setFilters] = useState<Record<Tab, Filter>>({
    current: { ...EMPTY },
    upcoming: { ...EMPTY },
    exits: { ...EMPTY },
    history: { ...EMPTY },
  });
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ ...DEFAULT_SORT });
  const [page, setPage] = useState(1);
  const [wizard, setWizard] = useState(false);
  const [confirm, setConfirm] = useState<{
    person: PayrollPerson;
    kind: ActionKind;
    step: number;
  } | null>(null);
  const [details, setDetails] = useState<ExitDetails>({
    exitDate: today,
    type: "Renuncia",
    reason: reasons[0],
    personalEmail: "",
    rehireable: false,
  });
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const f = filters[tab];
  // Search is sent to the server 300 ms after the last keystroke (immediately on tab change).
  const [debounced, setDebounced] = useState({ tab, q: f.q });
  useEffect(() => {
    if (debounced.tab !== tab) {
      setDebounced({ tab, q: f.q });
      return;
    }
    const timer = setTimeout(() => setDebounced({ tab, q: f.q }), 300);
    return () => clearTimeout(timer);
  }, [tab, f.q, debounced.tab]);
  const searchQ = debounced.tab === tab ? debounced.q : f.q;
  const base =
    tab === "current"
      ? model.active
      : tab === "upcoming"
        ? model.upcoming
        : tab === "exits"
          ? model.leaving
          : model.historical;
  const fields: { key: keyof Filter; label: string }[] = [
    { key: "dept", label: t("payroll.fields.dept") },
    { key: "role", label: t("payroll.fields.role") },
    ...(tab === "current" || tab === "upcoming"
      ? [
          { key: "country" as const, label: t("payroll.fields.country") },
          { key: "modality" as const, label: t("payroll.fields.modality") },
        ]
      : [{ key: "lifecycle" as const, label: t("payroll.fields.lifecycle") }]),
    ...(tab === "exits"
      ? [
          { key: "exitType" as const, label: t("payroll.fields.exitType") },
          { key: "reason" as const, label: t("payroll.fields.reason") },
        ]
      : []),
  ];
  const activeFilters = Object.entries(f).filter(([k, v]) => v !== EMPTY[k as keyof Filter]).length;
  const update = (next: Filter) => {
    setFilters((fs) => ({ ...fs, [tab]: next }));
    setPage(1);
  };
  const query = buildQuery(tab, f, searchQ, sort);
  const pageQuery = usePayrollPage(pageInput(query, page));
  const visible = useMemo(
    () => (pageQuery.data?.rows ?? []).map((r) => toPayrollPerson(r, today)),
    [pageQuery.data, today],
  );
  const total = pageQuery.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  // A mutation or filter can shrink the tab below the current page: go to the last one.
  useEffect(() => {
    if (pageQuery.data && !pageQuery.isPlaceholderData && page > pages) setPage(pages);
  }, [pageQuery.data, pageQuery.isPlaceholderData, page, pages]);
  const columns: { key: SortKey; label: string }[] = [
    { key: "name", label: t("payroll.fields.name") },
    { key: "role", label: t("payroll.fields.role") },
    { key: "dept", label: t("payroll.fields.dept") },
    ...(tab === "current" || tab === "upcoming"
      ? [
          { key: "country" as const, label: t("payroll.fields.countryOfResidence") },
          { key: "modality" as const, label: t("payroll.fields.modality") },
        ]
      : []),
    { key: "joined", label: t("payroll.fields.joined") },
    ...(tab === "current" || tab === "upcoming"
      ? [
          { key: "birthday" as const, label: t("payroll.fields.birthday") },
          { key: "lead" as const, label: t("payroll.fields.lead") },
        ]
      : []),
    ...(tab === "exits" || tab === "history"
      ? [
          { key: "exitDate" as const, label: t("payroll.fields.exitDate") },
          { key: "tenure" as const, label: t("payroll.fields.tenure") },
        ]
      : []),
    ...(tab !== "exits" ? [{ key: "email" as const, label: t("payroll.fields.email") }] : []),
    ...(tab === "exits" || tab === "history"
      ? [{ key: "personalEmail" as const, label: t("payroll.fields.personalEmail") }]
      : []),
    ...(tab === "exits"
      ? [
          { key: "exitType" as const, label: t("payroll.fields.exitType") },
          { key: "reason" as const, label: t("payroll.fields.reason") },
          { key: "rehireable" as const, label: t("payroll.fields.rehireable") },
        ]
      : []),
    { key: "lifecycle", label: t("payroll.fields.lifecycle") },
  ];
  const cellValue = (p: PayrollPerson, key: SortKey): string =>
    key === "tenure"
      ? t("payroll.tenureValue", {
          years: Math.floor(tenure(p, today) / 365),
          months: Math.floor((tenure(p, today) % 365) / 30),
        })
      : key === "rehireable"
        ? p.rehireable === null
          ? "—"
          : p.rehireable
            ? t("payroll.yes")
            : t("payroll.no")
        : ["joined", "exitDate", "birthday"].includes(key)
          ? fmt(String(p[key] ?? ""), locale)
          : valueLabel(String(p[key] ?? "—"));
  const exportCsv = async () => {
    setExporting(true);
    try {
      const { rows } = await exportPayrollFn({ data: query });
      const people = rows.map((r) => toPayrollPerson(r, today));
      const text = [
        columns.map((c) => c.label),
        ...people.map((p) => columns.map((c) => cellValue(p, c.key))),
      ]
        .map((row) => row.map((v) => `"${csvSafe(v).replace(/"/g, '""')}"`).join(","))
        .join("\r\n");
      const url = URL.createObjectURL(
        new Blob([String.fromCharCode(0xfeff), text], { type: "text/csv;charset=utf-8" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = `huma-${tab}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(t(`people.errors.${errorCode(e)}`));
    } finally {
      setExporting(false);
    }
  };
  const open = (person: PayrollPerson, kind: ActionKind) => {
    setConfirm({ person, kind, step: 1 });
    setDetails({
      exitDate: today,
      type: "Renuncia",
      reason: reasons[0],
      personalEmail: person.personalEmail,
      rehireable: false,
    });
    setOther("");
  };
  const finish = async (mode?: "onb" | "direct") => {
    if (!confirm || busy) return;
    const { person, kind } = confirm;
    const ref = { id: person.id, name: person.name };
    const onboarding = kind === "onb" || mode === "onb";
    if (kind === "off") {
      if (
        !details.exitDate ||
        details.exitDate < person.joined ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.personalEmail.trim()) ||
        (details.reason === "Otro" && !other.trim())
      ) {
        toast.error(t("payroll.toast.invalidExit"));
        return;
      }
    }
    setBusy(true);
    try {
      if (kind === "off")
        await actions.startOffboarding(ref, {
          exitDate: details.exitDate,
          exitType: fromLabel.exitType(details.type) ?? "resignation",
          reason: details.reason === "Otro" ? other.trim() : details.reason,
          rehireEligible: details.rehireable,
          personalEmail: details.personalEmail.trim(),
        });
      else if (kind === "cancel") await actions.cancelExit(ref);
      else if (onboarding) await actions.startOnboarding(ref);
      else await actions.reactivateToPayroll(ref);
    } catch (e) {
      const code = errorCode(e);
      toast.error(t(`people.errors.${code}`));
      // Someone else changed this person: show the current state.
      if (code === "invalid_transition" || code === "not_found")
        void queryClient.invalidateQueries({ queryKey: peopleKeys.all(orgId) });
      return;
    } finally {
      setBusy(false);
    }
    setConfirm(null);
    toast.success(t(toastKeys[kind]));
    if (onboarding) navigate({ to: "/dashboard/onboarding" });
  };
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle>{t("payroll.pageTitle")}</PageTitle>
        {canHire && (
          <Button onClick={() => setWizard(true)}>
            <Plus />
            {t("payroll.addEmployee")}
          </Button>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            id: "current",
            label: t("payroll.kpi.current"),
            value: model.counts.active,
            icon: Users,
          },
          {
            id: "exits",
            label: t("payroll.kpi.exits"),
            value: model.counts.exits,
            icon: UserMinus,
          },
          {
            id: "historical",
            label: t("payroll.kpi.historical"),
            value: model.counts.historical,
            icon: History,
          },
          {
            id: "delta",
            label: t("payroll.kpi.delta"),
            value: `${model.counts.delta >= 0 ? "+" : ""}${model.counts.delta}`,
            icon: TrendingUp,
          },
        ].map((k) => (
          <Card key={k.id} className="flex items-center gap-3 p-5">
            <span className="rounded-md bg-primary/10 p-3 text-primary">
              <k.icon />
            </span>
            <div>
              <p className="text-xs text-muted-foreground">{k.label}</p>
              <p className="text-2xl font-bold">{k.value}</p>
            </div>
          </Card>
        ))}
      </div>
      {canHire && <PendingDrafts />}
      <div role="tablist" aria-label={t("payroll.tabsLabel")} className="flex flex-wrap gap-2">
        {tabs.map((tb) => (
          <Button
            key={tb.id}
            role="tab"
            aria-selected={tab === tb.id}
            variant={tab === tb.id ? "default" : "outline"}
            onClick={() => {
              setTab(tb.id);
              setPage(1);
              setSort({ ...DEFAULT_SORT });
            }}
          >
            {t(tb.labelKey)}
            {Object.entries(filters[tb.id]).some(([k, v]) => v !== EMPTY[k as keyof Filter]) && (
              <Badge variant="secondary">{t("payroll.filtersBadge")}</Badge>
            )}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3 border-y border-border py-4">
        <div className="min-w-52 flex-1">
          <Label htmlFor="payroll-search">{t("payroll.searchLabelFields")}</Label>
          <div className="relative mt-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              id="payroll-search"
              className="pl-9"
              value={f.q}
              maxLength={100}
              placeholder={t("payroll.searchPlaceholder")}
              onChange={(e) => update({ ...f, q: e.target.value })}
            />
          </div>
        </div>
        {fields.map(({ key, label }) => (
          <div key={key} className="w-40">
            <Label>{label}</Label>
            <Select value={f[key]} onValueChange={(v) => update({ ...f, [key]: v })}>
              <SelectTrigger
                aria-label={label}
                className={`mt-1 ${f[key] !== "all" ? "border-primary ring-1 ring-primary" : ""}`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("payroll.allOf", { label })}</SelectItem>
                {Array.from(new Set(base.map((p) => String(p[key as keyof PayrollPerson] ?? ""))))
                  // "—" stands for an empty value, which the server cannot filter on.
                  .filter((v) => v && v !== "—")
                  .sort()
                  .map((v) => (
                    <SelectItem value={v} key={v}>
                      {valueLabel(v)}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
        ))}
        {activeFilters > 0 && (
          <Button variant="ghost" onClick={() => update({ ...EMPTY })}>
            <X />
            {t("payroll.clearFilters")} <Badge variant="secondary">{activeFilters}</Badge>
          </Button>
        )}
        <Button variant="outline" onClick={() => void exportCsv()} disabled={exporting}>
          <Download />
          {t("payroll.downloadCsv")}
        </Button>
      </div>
      <div
        aria-busy={pageQuery.isFetching}
        className={`overflow-x-auto border border-border rounded-md transition-opacity ${
          pageQuery.isPlaceholderData ? "opacity-60" : ""
        }`}
      >
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map((c) =>
                serverSort[c.key] ? (
                  <TableHead
                    key={c.key}
                    aria-sort={
                      sort.key === c.key ? (sort.asc ? "ascending" : "descending") : "none"
                    }
                  >
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setSort({ key: c.key, asc: sort.key === c.key ? !sort.asc : true })
                      }
                    >
                      {c.label}
                      <ArrowUpDown className="h-3 w-3" />
                    </Button>
                  </TableHead>
                ) : (
                  <TableHead key={c.key}>
                    <span className="inline-flex h-8 items-center px-3 text-sm font-medium">
                      {c.label}
                    </span>
                  </TableHead>
                ),
              )}
              {showActions && <TableHead>{t("payroll.actions")}</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {!pageQuery.isError &&
              visible.map((p) => (
                <TableRow key={p.id}>
                  {columns.map((c) => (
                    <TableCell key={c.key}>
                      {c.key === "name" ? (
                        <Link
                          to="/dashboard/records"
                          search={{ person: p.id }}
                          className="font-medium text-primary hover:underline"
                        >
                          {p.name}
                        </Link>
                      ) : c.key === "email" || c.key === "personalEmail" ? (
                        <Mail value={p[c.key]} />
                      ) : c.key === "lifecycle" ? (
                        <Badge
                          variant={p.lifecycle === "En proceso de baja" ? "outline" : "secondary"}
                          className={
                            p.lifecycle === "En proceso de baja"
                              ? "bg-warning/20 text-warning-foreground"
                              : ""
                          }
                        >
                          {valueLabel(p.lifecycle)}
                        </Badge>
                      ) : (
                        cellValue(p, c.key)
                      )}
                    </TableCell>
                  ))}
                  {showActions && (
                    <TableCell>
                      <div className="flex flex-nowrap gap-1">
                        {canEditPerson && (
                          <Button variant="ghost" size="sm" onClick={() => setEditId(p.id)}>
                            <Pencil />
                            {t("employeeEdit.action")}
                          </Button>
                        )}
                        {tab === "upcoming"
                          ? allowed.onb && (
                              <Button variant="ghost" size="sm" onClick={() => open(p, "onb")}>
                                <Rocket />
                                {t("payroll.rowActions.startOnboarding")}
                              </Button>
                            )
                          : p.lifecycle === "En proceso de baja"
                            ? allowed.cancel && (
                                <Button variant="ghost" size="sm" onClick={() => open(p, "cancel")}>
                                  <Undo2 />
                                  {t("payroll.rowActions.cancelExit")}
                                </Button>
                              )
                            : p.lifecycle === "Baja"
                              ? allowed.react && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => open(p, "react")}
                                  >
                                    <RotateCcw />
                                    {t("payroll.rowActions.reactivate")}
                                  </Button>
                                )
                              : allowed.off && (
                                  <Button variant="ghost" size="sm" onClick={() => open(p, "off")}>
                                    <UserX />
                                    {t("payroll.rowActions.offboard")}
                                  </Button>
                                )}
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            {(pageQuery.isError || visible.length === 0) && (
              <TableRow>
                <TableCell
                  colSpan={columns.length + (showActions ? 1 : 0)}
                  className="py-8 text-center"
                >
                  {pageQuery.isError ? (
                    <div className="flex flex-col items-center gap-2">
                      <span role="alert">
                        {t(`people.errors.${peopleErrorCode(pageQuery.error)}`)}
                      </span>
                      <Button variant="outline" size="sm" onClick={() => void pageQuery.refetch()}>
                        <RotateCcw />
                        {t("payroll.retry")}
                      </Button>
                    </div>
                  ) : pageQuery.isPending ? (
                    <span className="text-muted-foreground">{t("people.loading")}</span>
                  ) : model.all.length === 0 ? (
                    t("people.empty")
                  ) : (
                    t("payroll.noResults")
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <div>
          {t("payroll.showing", {
            from: total ? (currentPage - 1) * PAGE_SIZE + 1 : 0,
            to: Math.min(currentPage * PAGE_SIZE, total),
            total,
          })}
          {tab === "current" && (
            <p className="text-xs">{t("payroll.totalNote", { count: model.counts.active })}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label={t("payroll.prevPage")}
            disabled={currentPage === 1}
            onClick={() => setPage(currentPage - 1)}
          >
            <ChevronLeft />
          </Button>
          {currentPage} / {pages}
          <Button
            variant="outline"
            size="icon"
            aria-label={t("payroll.nextPage")}
            disabled={currentPage === pages}
            onClick={() => setPage(currentPage + 1)}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>
      <Dialog open={!!confirm} onOpenChange={(v) => !v && !busy && setConfirm(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t(dialogTitleKeys[confirm?.kind ?? "onb"])}</DialogTitle>
          </DialogHeader>
          <p className="font-semibold">{confirm?.person.name}</p>
          {confirm?.step === 1 && <p>{t(dialogQuestionKeys[confirm.kind])}</p>}
          {confirm?.step === 2 && confirm.kind === "off" && (
            <div className="space-y-3">
              <div>
                <Label htmlFor="exit-date">{t("payroll.fields.exitDate")}</Label>
                <Input
                  id="exit-date"
                  type="date"
                  min={confirm.person.joined}
                  value={details.exitDate}
                  onChange={(e) => setDetails({ ...details, exitDate: e.target.value })}
                />
              </div>
              <div>
                <Label>{t("payroll.fields.exitType")}</Label>
                <Select
                  value={details.type}
                  onValueChange={(v) => setDetails({ ...details, type: v as ExitTypeLabel })}
                >
                  <SelectTrigger aria-label={t("payroll.fields.exitType")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["Renuncia", "Desvinculación"].map((v) => (
                      <SelectItem key={v} value={v}>
                        {valueLabel(v)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>{t("payroll.fields.reason")}</Label>
                <Select
                  value={details.reason}
                  onValueChange={(v) => setDetails({ ...details, reason: v })}
                >
                  <SelectTrigger aria-label={t("payroll.fields.reason")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {reasons.map((v) => (
                      <SelectItem key={v} value={v}>
                        {valueLabel(v)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {details.reason === "Otro" && (
                <div>
                  <Label htmlFor="other-reason">{t("payroll.dialog.otherReason")}</Label>
                  <Input
                    id="other-reason"
                    value={other}
                    maxLength={200}
                    onChange={(e) => setOther(e.target.value)}
                  />
                </div>
              )}
              <div>
                <Label htmlFor="personal-email">{t("payroll.fields.personalEmail")}</Label>
                <Input
                  id="personal-email"
                  type="email"
                  value={details.personalEmail}
                  onChange={(e) => setDetails({ ...details, personalEmail: e.target.value })}
                />
              </div>
              <Label className="flex items-center gap-2">
                <Checkbox
                  checked={details.rehireable}
                  onCheckedChange={(v) => setDetails({ ...details, rehireable: v === true })}
                />
                {t("payroll.fields.rehireable")}
              </Label>
            </div>
          )}
          {confirm?.step === 2 && confirm.kind === "react" && (
            <div className="flex flex-col gap-2">
              <Button disabled={busy} onClick={() => void finish("onb")}>
                <Rocket />
                {t("payroll.dialog.startOnboardingProcess")}
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => void finish("direct")}>
                <RotateCcw />
                {t("payroll.dialog.moveToCurrent")}
              </Button>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setConfirm(null)}>
              {confirm?.kind === "cancel" ? t("payroll.dialog.back") : t("payroll.dialog.cancel")}
            </Button>
            {confirm && !(confirm.kind === "react" && confirm.step === 2) && (
              <Button
                disabled={busy}
                onClick={() => {
                  if (confirm.kind === "onb" || confirm.kind === "cancel" || confirm.step === 2)
                    void finish();
                  else setConfirm({ ...confirm, step: 2 });
                }}
              >
                {confirm.kind === "off"
                  ? confirm.step === 1
                    ? t("payroll.dialog.confirm.offStart")
                    : t("payroll.dialog.confirm.offSave")
                  : confirm.kind === "cancel"
                    ? t("payroll.dialog.confirm.cancel")
                    : confirm.kind === "onb"
                      ? t("payroll.dialog.confirm.onb")
                      : t("payroll.dialog.confirm.react")}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
