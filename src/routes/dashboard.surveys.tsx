import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { PageTitle } from "@/components/page-title";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { SurveyTemplateDialog, LaunchSurveyDialog } from "@/components/survey-dialogs";
import { SurveyReport } from "@/components/survey-report";
import {
  DEFAULT_CATEGORIES,
  findTemplate,
  readCategories,
  readLaunched,
  upsertTemplate,
  writeCategories,
  writeLaunched,
  type LaunchedSurvey,
  type SurveyCategory,
  type SurveyTemplate,
} from "@/lib/survey-model";
import {
  ALL_AREAS,
  DEMO_RUNS,
  analyzeRun,
  runFromLaunched,
  type SurveyRun,
} from "@/lib/survey-results";
import { usePeopleStore } from "@/lib/people-store";
import { payrollModel } from "@/lib/payroll-model";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  ChevronDown,
  ChevronUp,
  Eye,
  Sparkles,
  BarChart3,
  FileText,
  TrendingUp,
  Pencil,
} from "lucide-react";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/dashboard/surveys")({
  head: () =>
    humaHead(
      "Encuestas",
      "Encuestas de pulso, clima, capacitaciones y eventos, con resultados por pregunta, área y dimensión.",
    ),
  component: Surveys,
});

const TYPE_LABEL: Record<string, string> = {
  pulse: "Pulso",
  clima: "Clima",
  capacitacion: "Capacitación",
  eventos: "Eventos",
};
const FINISHED_KEY = "huma-surveys-finished";
const readFinished = (): SurveyRun[] => {
  try {
    return JSON.parse(localStorage.getItem(FINISHED_KEY) ?? "[]") as SurveyRun[];
  } catch {
    return [];
  }
};
const writeFinished = (runs: SurveyRun[]) => {
  try {
    localStorage.setItem(FINISHED_KEY, JSON.stringify(runs));
  } catch {
    /* almacenamiento no disponible */
  }
};
const fmtDate = (d: string) => d.split("-").reverse().join("/");

function CategoryAccordion({
  cat,
  open,
  onToggle,
  onView,
  onEdit,
  onUse,
}: {
  cat: SurveyCategory;
  open: boolean;
  onToggle: () => void;
  onView: (t: SurveyTemplate) => void;
  onEdit: (t: SurveyTemplate) => void;
  onUse: (t: SurveyTemplate) => void;
}) {
  return (
    <Card className="overflow-hidden p-0">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between px-5 py-4 text-left transition-colors hover:bg-muted/40"
      >
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-celeste text-ciruela">
            <FileText className="h-4 w-4" />
          </div>
          <div>
            <p className="text-base font-semibold">{cat.label}</p>
            <p className="text-xs text-muted-foreground">
              {cat.templates.length} plantillas disponibles
            </p>
          </div>
        </div>
        {open ? (
          <ChevronUp className="h-5 w-5 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-5 w-5 text-muted-foreground" />
        )}
      </button>
      {open && (
        <ul className="divide-y divide-border border-t border-border">
          {cat.templates.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div>
                <p className="text-sm font-medium">{t.name}</p>
                <p className="text-xs text-muted-foreground">
                  {t.desc}
                  {t.desc ? " · " : ""}
                  {t.questions.length} preguntas
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" className="gap-1.5" onClick={() => onView(t)}>
                  <Eye className="h-3.5 w-3.5" /> Ver
                </Button>
                <Button size="sm" variant="outline" className="gap-1.5" onClick={() => onEdit(t)}>
                  <Pencil className="h-3.5 w-3.5" /> Editar
                </Button>
                <Button size="sm" className="gap-1.5" onClick={() => onUse(t)}>
                  <Sparkles className="h-3.5 w-3.5" /> Utilizar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Surveys() {
  const [tab, setTab] = useState<"plantillas" | "resultados">("plantillas");
  const [cats, setCats] = useState<SurveyCategory[]>(DEFAULT_CATEGORIES);
  const [launched, setLaunched] = useState<LaunchedSurvey[]>([]);
  const [finished, setFinished] = useState<SurveyRun[]>([]);
  useEffect(() => {
    setCats(readCategories());
    setLaunched(readLaunched());
    setFinished(readFinished());
  }, []);
  const [openCat, setOpenCat] = useState<string>(DEFAULT_CATEGORIES[0].id);
  const [dialog, setDialog] = useState<{
    mode: "view" | "edit" | "create";
    template?: SurveyTemplate;
    categoryId?: string;
  } | null>(null);
  const [launching, setLaunching] = useState<SurveyTemplate | null>(null);
  const [query, setQuery] = useState("");

  const today = new Date().toLocaleDateString("sv-SE");
  const store = usePeopleStore();
  const model = useMemo(() => payrollModel(store, today), [store, today]);
  const people = model.active;
  const peopleAreas = useMemo(
    () => Array.from(new Set(people.map((p) => p.dept))).sort(),
    [people],
  );
  const countFor = (area: string) =>
    area === ALL_AREAS ? people.length : people.filter((p) => p.dept === area).length;
  const categoryOf = (templateId: string) =>
    findTemplate(templateId, cats)?.category.id ?? cats[0]?.id ?? "";

  const saveTemplate = (categoryId: string, t: SurveyTemplate) => {
    const next = upsertTemplate(cats, categoryId, t);
    setCats(next);
    writeCategories(next);
    setOpenCat(categoryId);
    toast.success(dialog?.mode === "create" ? `Encuesta "${t.name}" creada` : "Cambios guardados");
    setDialog(null);
  };
  const launch = (area: string, closesAt: string, name: string) => {
    if (!launching) return;
    // Se guardan las preguntas tal como se enviaron.
    const item: LaunchedSurvey = {
      id: `L-${Date.now()}`,
      templateId: launching.id,
      name,
      categoryId: categoryOf(launching.id),
      area,
      recipients: countFor(area),
      launchedAt: new Date().toISOString(),
      closesAt,
      questions: launching.questions,
    };
    const next = [item, ...launched];
    setLaunched(next);
    writeLaunched(next);
    setLaunching(null);
    setTab("resultados");
    toast.success(`Encuesta enviada a ${item.recipients} personas`, {
      description: `Se puede responder hasta el ${fmtDate(closesAt)}.`,
    });
  };
  /** Al cerrarla, pasa a finalizadas con sus respuestas y se abre el análisis. */
  const closeSurvey = (l: LaunchedSurvey) => {
    const run = runFromLaunched(l, today, cats);
    const nextFinished = [run, ...finished];
    setFinished(nextFinished);
    writeFinished(nextFinished);
    const nextLaunched = launched.filter((x) => x.id !== l.id);
    setLaunched(nextLaunched);
    writeLaunched(nextLaunched);
    setAnalyzed(run.id);
    toast.success("Encuesta cerrada", { description: "Ya podés ver sus resultados." });
  };
  // Avance estimado de respuestas mientras está abierta (llegan más los primeros días).
  const progressOf = (l: LaunchedSurvey) => {
    const total = Math.max(1, Date.parse(l.closesAt) - Date.parse(l.launchedAt));
    const elapsed = Math.min(1, Math.max(0, (Date.now() - Date.parse(l.launchedAt)) / total));
    return Math.round(l.recipients * 0.78 * Math.sqrt(elapsed));
  };

  // Resultados
  const [fYear, setFYear] = useState("all");
  const [fType, setFType] = useState("all");
  const [fArea, setFArea] = useState("all");
  const [analyzed, setAnalyzed] = useState<string | null>(null);

  const runs = useMemo(
    () => [...finished, ...DEMO_RUNS].sort((a, b) => b.date.localeCompare(a.date)),
    [finished],
  );
  const reports = useMemo(
    () => new Map(runs.map((r) => [r.id, analyzeRun(r, runs, model.all)])),
    [runs, model.all],
  );

  const years = useMemo(
    () =>
      Array.from(new Set(runs.map((r) => r.date.slice(0, 4))))
        .sort()
        .reverse(),
    [runs],
  );
  const types = useMemo(() => Array.from(new Set(runs.map((r) => r.categoryId))), [runs]);
  const areas = useMemo(() => Array.from(new Set(runs.map((r) => r.area))).sort(), [runs]);
  const filteredResults = useMemo(
    () =>
      runs.filter(
        (r) =>
          (fYear === "all" || r.date.startsWith(fYear)) &&
          (fType === "all" || r.categoryId === fType) &&
          (fArea === "all" || r.area === fArea) &&
          (!query.trim() ||
            [r.name, TYPE_LABEL[r.categoryId], r.area]
              .join(" ")
              .toLowerCase()
              .includes(query.trim().toLowerCase())),
      ),
    [runs, fYear, fType, fArea, query],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageTitle>ENCUESTAS</PageTitle>
        <Button
          className="gap-1.5"
          onClick={() => setDialog({ mode: "create", categoryId: openCat || cats[0]?.id })}
        >
          <Plus className="h-4 w-4" /> Crear nueva encuesta
        </Button>
      </div>

      {/* Tabs */}
      <div className="inline-flex rounded-2xl border border-border bg-card p-1.5 shadow-sm">
        {(
          [
            { key: "plantillas", label: "Plantillas disponibles", Icon: FileText },
            { key: "resultados", label: "Resultados", Icon: TrendingUp },
          ] as const
        ).map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                "inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-all",
                active
                  ? "bg-ciruela text-crema shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <t.Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === "plantillas" && (
        <div className="space-y-3">
          {cats.map((c) => (
            <CategoryAccordion
              key={c.id}
              cat={c}
              open={openCat === c.id}
              onToggle={() => setOpenCat(openCat === c.id ? "" : c.id)}
              onView={(t) => setDialog({ mode: "view", template: t, categoryId: c.id })}
              onEdit={(t) => setDialog({ mode: "edit", template: t, categoryId: c.id })}
              onUse={setLaunching}
            />
          ))}
        </div>
      )}

      {tab === "resultados" && (
        <div className="space-y-4">
          <Card className="flex flex-wrap items-center gap-3 p-4">
            <Select value={fYear} onValueChange={setFYear}>
              <SelectTrigger className="w-[140px]">
                <SelectValue placeholder="Año" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los años</SelectItem>
                {years.map((y) => (
                  <SelectItem key={y} value={y}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={fType} onValueChange={setFType}>
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Tipo" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los tipos</SelectItem>
                {types.map((t) => (
                  <SelectItem key={t} value={t}>
                    {TYPE_LABEL[t] ?? t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={fArea} onValueChange={setFArea}>
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder="Área" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas las áreas</SelectItem>
                {areas.map((a) => (
                  <SelectItem key={a} value={a}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="relative min-w-[200px] flex-1">
              <Input
                placeholder="Buscar encuesta…"
                className="pl-3"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Buscar encuesta"
              />
            </div>
          </Card>

          {launched.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                En curso
              </p>
              {launched.map((l) => {
                const so = progressOf(l);
                return (
                  <Card
                    key={l.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold">{l.name}</p>
                        <Badge className="bg-lima text-ciruela hover:bg-lima">En curso</Badge>
                        <Badge variant="outline">{l.area}</Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {so}/{l.recipients} respuestas · Lanzada el{" "}
                        {new Date(l.launchedAt).toLocaleDateString("es-AR")} · Cierra el{" "}
                        {fmtDate(l.closesAt)}
                      </p>
                      <div className="mt-2 h-1.5 max-w-sm overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-ciruela"
                          style={{
                            width: `${Math.round((so / Math.max(1, l.recipients)) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => closeSurvey(l)}>
                      Cerrar encuesta
                    </Button>
                  </Card>
                );
              })}
              <p className="pt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Finalizadas
              </p>
            </div>
          )}
          <div className="space-y-3">
            {filteredResults.map((r) => {
              const rep = reports.get(r.id)!;
              const isOpen = analyzed === r.id;
              return (
                <Card key={r.id} className="overflow-hidden p-0">
                  <div className="flex flex-wrap items-center justify-between gap-4 p-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold">{r.name}</p>
                        <Badge variant="secondary">
                          {TYPE_LABEL[r.categoryId] ?? r.categoryId}
                        </Badge>
                        <Badge variant="outline">{r.area}</Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {rep.responses}/{rep.invited} respuestas ({rep.participation}%) · cerró el{" "}
                        {fmtDate(r.date)}
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <p className="font-display text-2xl font-extrabold leading-none">
                          {rep.score}%
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          favorable · {rep.status.label}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        className="gap-1.5"
                        onClick={() => setAnalyzed(isOpen ? null : r.id)}
                      >
                        <BarChart3 className="h-3.5 w-3.5" /> {isOpen ? "Cerrar" : "Ver resultados"}
                      </Button>
                    </div>
                  </div>
                  {isOpen && (
                    <div className="border-t border-border bg-background/60 p-4">
                      <SurveyReport report={rep} />
                    </div>
                  )}
                </Card>
              );
            })}
            {filteredResults.length === 0 && (
              <Card className="p-6 text-center text-sm text-muted-foreground">
                No hay encuestas con los filtros seleccionados.
              </Card>
            )}
          </div>
        </div>
      )}
      <SurveyTemplateDialog
        mode={dialog?.mode ?? null}
        template={dialog?.template}
        categoryId={dialog?.categoryId}
        categories={cats}
        onClose={() => setDialog(null)}
        onSave={saveTemplate}
      />
      <LaunchSurveyDialog
        template={launching}
        areas={peopleAreas}
        countFor={countFor}
        onClose={() => setLaunching(null)}
        onLaunch={launch}
      />
    </div>
  );
}
