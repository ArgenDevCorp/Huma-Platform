import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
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
} from "lucide-react";
import { peopleStore, usePeopleStore, type ExitDetails } from "@/lib/people-store";
import { payrollModel, type PayrollPerson } from "@/lib/payroll-model";
import { toast } from "sonner";
import { translate, useT } from "@/lib/i18n";

export const Route = createFileRoute("/dashboard/payroll")({
  component: Payroll,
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
const today = () => new Date().toLocaleDateString("sv-SE");
const fmt = (s: string, locale: string) =>
  s
    ? new Intl.DateTimeFormat(locale, {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${s}T00:00:00Z`))
    : "—";
const tenure = (p: PayrollPerson) =>
  Math.max(0, Math.floor((Date.parse(p.exitDate || today()) - Date.parse(p.joined)) / 86400000));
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
  const { t, lang } = useT();
  const locale = t("payroll.locale");
  const valueLabel = (v: string) => (valueKeys[v] ? t(valueKeys[v]) : v);
  const store = usePeopleStore();
  const model = useMemo(() => payrollModel(store, today()), [store]);
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("current");
  const [filters, setFilters] = useState<Record<Tab, Filter>>({
    current: { ...EMPTY },
    upcoming: { ...EMPTY },
    exits: { ...EMPTY },
    history: { ...EMPTY },
  });
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: "name", asc: true });
  const [page, setPage] = useState(1);
  const [wizard, setWizard] = useState(false);
  const [confirm, setConfirm] = useState<{
    person: PayrollPerson;
    kind: "onb" | "off" | "cancel" | "react";
    step: number;
  } | null>(null);
  const [details, setDetails] = useState<ExitDetails>({
    exitDate: today(),
    type: "Renuncia",
    reason: reasons[0],
    personalEmail: "",
    rehireable: false,
  });
  const [other, setOther] = useState("");
  const f = filters[tab];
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
  const filtered = base
    .filter(
      (p) =>
        Object.values(p).join(" ").toLocaleLowerCase().includes(f.q.trim().toLocaleLowerCase()) &&
        fields.every(({ key }) => f[key] === "all" || p[key as keyof PayrollPerson] === f[key]),
    )
    .sort((a, b) => {
      const av = sort.key === "tenure" ? tenure(a) : String(a[sort.key] ?? "");
      const bv = sort.key === "tenure" ? tenure(b) : String(b[sort.key] ?? "");
      return (
        (typeof av === "number" && typeof bv === "number"
          ? av - bv
          : String(av).localeCompare(String(bv), lang, { numeric: true })) * (sort.asc ? 1 : -1)
      );
    });
  const pages = Math.max(1, Math.ceil(filtered.length / 10));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * 10, currentPage * 10);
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
          years: Math.floor(tenure(p) / 365),
          months: Math.floor((tenure(p) % 365) / 30),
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
  const exportCsv = () => {
    const text = [
      columns.map((c) => c.label),
      ...filtered.map((p) => columns.map((c) => cellValue(p, c.key))),
    ]
      .map((row) => row.map((v) => `"${v.replace(/"/g, '""')}"`).join(","))
      .join("\r\n");
    const url = URL.createObjectURL(new Blob(["\ufeff", text], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `huma-${tab}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const open = (person: PayrollPerson, kind: "onb" | "off" | "cancel" | "react") => {
    setConfirm({ person, kind, step: 1 });
    setDetails({
      exitDate: today(),
      type: "Renuncia",
      reason: reasons[0],
      personalEmail: person.personalEmail,
      rehireable: false,
    });
    setOther("");
  };
  const finish = (mode?: "onb" | "direct") => {
    if (!confirm) return;
    const { person, kind } = confirm;
    if (kind === "off") {
      if (
        !details.exitDate ||
        details.exitDate < person.joined ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.personalEmail) ||
        (details.reason === "Otro" && !other.trim())
      ) {
        toast.error(t("payroll.toast.invalidExit"));
        return;
      }
      peopleStore.startOffboarding(person, details.exitDate, {
        ...details,
        reason: details.reason === "Otro" ? other.trim() : details.reason,
      });
    } else if (kind === "cancel") peopleStore.cancelExit(person);
    else if (kind === "onb" || mode === "onb") peopleStore.startOnboarding(person);
    else peopleStore.reactivateToPayroll(person);
    setConfirm(null);
    toast.success(t(toastKeys[kind]));
    if (kind === "onb" || mode === "onb") navigate({ to: "/dashboard/onboarding" });
  };
  return (
    <div className="space-y-6">
      <NewHireWizard open={wizard} onOpenChange={setWizard} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle>{t("payroll.pageTitle")}</PageTitle>
        <Button onClick={() => setWizard(true)}>
          <Plus />
          {t("payroll.addEmployee")}
        </Button>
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
      <PendingDrafts />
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
              setSort({ key: "name", asc: true });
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
          <Label htmlFor="payroll-search">{t("payroll.searchLabel")}</Label>
          <div className="relative mt-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              id="payroll-search"
              className="pl-9"
              value={f.q}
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
                  .filter(Boolean)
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
        <Button variant="outline" onClick={exportCsv}>
          <Download />
          {t("payroll.downloadCsv")}
        </Button>
      </div>
      <div className="overflow-x-auto border border-border rounded-md">
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map((c) => (
                <TableHead
                  key={c.key}
                  aria-sort={sort.key === c.key ? (sort.asc ? "ascending" : "descending") : "none"}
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
              ))}
              <TableHead>{t("payroll.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((p) => (
              <TableRow key={p.id}>
                {columns.map((c) => (
                  <TableCell key={c.key}>
                    {c.key === "name" ? (
                      <Link
                        to="/dashboard/records"
                        search={{ person: p.name }}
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
                <TableCell>
                  <div className="flex flex-nowrap gap-1">
                    {tab === "upcoming" ? (
                      <Button variant="ghost" size="sm" onClick={() => open(p, "onb")}>
                        <Rocket />
                        {t("payroll.rowActions.startOnboarding")}
                      </Button>
                    ) : p.lifecycle === "En proceso de baja" ? (
                      <Button variant="ghost" size="sm" onClick={() => open(p, "cancel")}>
                        <Undo2 />
                        {t("payroll.rowActions.cancelExit")}
                      </Button>
                    ) : p.lifecycle === "Baja" ? (
                      <Button variant="ghost" size="sm" onClick={() => open(p, "react")}>
                        <RotateCcw />
                        {t("payroll.rowActions.reactivate")}
                      </Button>
                    ) : (
                      <Button variant="ghost" size="sm" onClick={() => open(p, "off")}>
                        <UserX />
                        {t("payroll.rowActions.offboard")}
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={columns.length + 1} className="py-8 text-center">
                  {t("payroll.noResults")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <div>
          {t("payroll.showing", {
            from: filtered.length ? (currentPage - 1) * 10 + 1 : 0,
            to: Math.min(currentPage * 10, filtered.length),
            total: filtered.length,
          })}
          {tab === "current" && (
            <p className="text-xs">{t("payroll.sampleNote", { count: model.counts.active })}</p>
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
      <Dialog open={!!confirm} onOpenChange={(v) => !v && setConfirm(null)}>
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
                  onValueChange={(v) => setDetails({ ...details, type: v as ExitDetails["type"] })}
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
              <Button onClick={() => finish("onb")}>
                <Rocket />
                {t("payroll.dialog.startOnboardingProcess")}
              </Button>
              <Button variant="outline" onClick={() => finish("direct")}>
                <RotateCcw />
                {t("payroll.dialog.moveToCurrent")}
              </Button>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              {confirm?.kind === "cancel" ? t("payroll.dialog.back") : t("payroll.dialog.cancel")}
            </Button>
            {confirm && !(confirm.kind === "react" && confirm.step === 2) && (
              <Button
                onClick={() => {
                  if (confirm.kind === "onb" || confirm.kind === "cancel" || confirm.step === 2)
                    finish();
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
