import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { PageTitle } from "@/components/page-title";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { SurveyTemplateDialog, LaunchSurveyDialog } from "@/components/survey-dialogs";
import {
  DEFAULT_CATEGORIES, readCategories, readLaunched, upsertTemplate, writeCategories, writeLaunched,
  type LaunchedSurvey, type SurveyCategory, type SurveyTemplate,
} from "@/lib/survey-model";
import { usePeopleStore } from "@/lib/people-store";
import { payrollModel } from "@/lib/payroll-model";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Plus, ChevronDown, ChevronUp, Eye, Sparkles, Download, Brain,
  FileText, TrendingUp, Zap, Pencil, Activity, Lightbulb, Target,
} from "lucide-react";
import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis, PieChart, Pie, Cell, RadarChart, Radar,
  PolarGrid, PolarAngleAxis, PolarRadiusAxis, Legend,
} from "recharts";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/dashboard/surveys")({ head: () => humaHead("Encuestas", "Encuestas de clima y seguimiento de respuestas del equipo."), component: Surveys });

const VIOLET = "#3A1747";
const TURQ = "#3A1747";

// Resultados históricos (mock)
type SurveyResult = {
  id: string;
  name: string;
  type: string;
  categoryId: string;
  area: string;
  year: number;
  responses: number;
  total: number;
  date: string;
};

const RESULTS: SurveyResult[] = [
  { id: "r1", name: "Clima Q2 2026",        type: "Clima",         categoryId: "clima",        area: "Toda la empresa", year: 2026, responses: 214, total: 260, date: "2026-06-15" },
  { id: "r2", name: "Pulso Q1 2026",        type: "Pulso",         categoryId: "pulse",        area: "Ingeniería",       year: 2026, responses: 42,  total: 48,  date: "2026-03-28" },
  { id: "r3", name: "Evento Fin de Año 2025", type: "Eventos",     categoryId: "eventos",      area: "Toda la empresa", year: 2025, responses: 180, total: 240, date: "2025-12-20" },
  { id: "r4", name: "Capacitación Interna Q4", type: "Capacitación", categoryId: "capacitacion", area: "Comercial",     year: 2025, responses: 32,  total: 38,  date: "2025-11-10" },
  { id: "r5", name: "Liderazgo y Comunicación", type: "Clima",     categoryId: "clima",        area: "Personas",        year: 2025, responses: 18,  total: 22,  date: "2025-09-05" },
];

function CategoryAccordion({
  cat, open, onToggle, onView, onEdit, onUse,
}: {
  cat: SurveyCategory; open: boolean; onToggle: () => void;
  onView: (t: SurveyTemplate) => void; onEdit: (t: SurveyTemplate) => void; onUse: (t: SurveyTemplate) => void;
}) {
  return (
    <Card className="overflow-hidden p-0">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between px-5 py-4 text-left transition-colors hover:bg-muted/40"
      >
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-xl" style={{ background: "#CBB7FF", color: VIOLET }}>
            <FileText className="h-4 w-4" />
          </div>
          <div>
            <p className="text-base font-semibold">{cat.label}</p>
            <p className="text-xs text-muted-foreground">{cat.templates.length} plantillas disponibles</p>
          </div>
        </div>
        {open ? <ChevronUp className="h-5 w-5 text-muted-foreground" /> : <ChevronDown className="h-5 w-5 text-muted-foreground" />}
      </button>
      {open && (
        <ul className="divide-y divide-border border-t border-border">
          {cat.templates.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div>
                <p className="text-sm font-medium">{t.name}</p>
                <p className="text-xs text-muted-foreground">{t.desc}{t.desc ? " · " : ""}{t.questions.length} preguntas</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" className="gap-1.5" onClick={() => onView(t)}><Eye className="h-3.5 w-3.5" /> Ver</Button>
                <Button size="sm" variant="outline" className="gap-1.5" onClick={() => onEdit(t)}><Pencil className="h-3.5 w-3.5" /> Editar</Button>
                <Button size="sm" className="gap-1.5" onClick={() => onUse(t)}><Sparkles className="h-3.5 w-3.5" /> Utilizar</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}


type Plan = {
  general: string[];
  byArea: { area: string; items: string[] }[];
};

const DIMENSION_ACTIONS: Record<string, string> = {
  "Favorabilidad": "Reforzar encuestas de seguimiento mensual y comunicar avances visibles a todo el equipo.",
  "Liderazgo": "Implementar un programa de coaching para mandos medios y sesiones de feedback 360°.",
  "Comunicación": "Establecer instancias quincenales de comunicación abierta (town halls) y canales de feedback anónimo.",
  "Objetivos": "Clarificar OKRs por equipo y revisar su alineación en reuniones trimestrales.",
  "eNPS": "Lanzar un plan de reconocimiento y beneficios enfocado en retención de talento.",
};

const AREA_ACTIONS: Record<string, string[]> = {
  "Comercial": [
    "Revisar esquema de comisiones y metas para alinear expectativas del equipo.",
    "Sesiones de feedback 1:1 mensuales entre líderes comerciales y su equipo.",
  ],
  "Marketing": [
    "Sostener las buenas prácticas actuales y documentarlas como caso de éxito interno.",
    "Compartir su modelo de trabajo colaborativo con otras áreas.",
  ],
  "Ingeniería": [
    "Auditar carga de trabajo y balancear sprints para reducir el desgaste técnico.",
    "Crear espacios de aprendizaje técnico (guild/tech talks) quincenales.",
  ],
  "Tecnología": [
    "Auditar carga de trabajo y balancear sprints para reducir el desgaste técnico.",
    "Crear espacios de aprendizaje técnico (guild/tech talks) quincenales.",
  ],
  "Personas": [
    "Reforzar el rol de RRHH como facilitador de conflictos y bienestar laboral.",
    "Relevar necesidades de capacitación específicas del área.",
  ],
  "RRHH": [
    "Reforzar el rol de RRHH como facilitador de conflictos y bienestar laboral.",
    "Relevar necesidades de capacitación específicas del área.",
  ],
  "Diseño": [
    "Fomentar espacios de crítica creativa estructurada para mejorar reconocimiento entre pares.",
    "Definir rutas de crecimiento profesional claras dentro del área.",
  ],
};

function generatePlan(r: SurveyResult, pieData: { name: string; v: number }[], bars: { k: string; v: number }[]): Plan {
  const weakDims = [...bars].sort((a, b) => a.v - b.v).slice(0, 2);
  const enpsBar = bars.find((b) => b.k === "eNPS");

  const general: string[] = weakDims.map(
    (d) => DIMENSION_ACTIONS[d.k] ?? `Diseñar un plan de mejora específico para la dimensión "${d.k}".`
  );
  if (enpsBar && enpsBar.v < 50 && !weakDims.some((d) => d.k === "eNPS")) {
    general.push(DIMENSION_ACTIONS["eNPS"]);
  }
  general.push(
    `Definir un responsable de seguimiento del plan de acción de "${r.name}" con revisión en 90 días.`
  );

  const sortedAreas = [...pieData].sort((a, b) => a.v - b.v);
  const priorityAreas = sortedAreas.filter((a) => a.v < 60).slice(0, 3);
  const areasToShow = priorityAreas.length > 0 ? priorityAreas : sortedAreas.slice(0, 2);

  const byArea = areasToShow.map((a) => {
    const base = AREA_ACTIONS[a.name] ?? [
      `Relevar en profundidad las causas de la baja favorabilidad (${a.v}%) en ${a.name}.`,
      `Definir un plan de acompañamiento junto al líder de ${a.name}.`,
    ];
    return { area: a.name, items: base };
  });

  return { general, byArea };
}

function IntelligentAnalysis({ r }: { r: SurveyResult }) {
  const reportRef = useRef<HTMLDivElement | null>(null);
  const printReport = () => {
    const el = reportRef.current;
    if (!el) return;
    el.classList.add("print-area");
    document.body.dataset.printing = "true";
    const done = () => { el.classList.remove("print-area"); delete document.body.dataset.printing; window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    toast.info('Elegí "Guardar como PDF" en la ventana de impresión.');
    window.print();
  };
  // Datos mock que cambian según el tipo
  const isClima = r.categoryId === "clima";
  const isEvento = r.categoryId === "eventos";
  const isCap = r.categoryId === "capacitacion";

  const pieData = [
    { name: "Ingeniería", v: 68, color: VIOLET },
    { name: "Comercial",  v: 52, color: TURQ },
    { name: "Marketing",  v: 41, color: "#3A1747" },
    { name: "Personas",   v: 34, color: "#3A1747" },
    { name: "Diseño",     v: 19, color: "#3A1747" },
  ];
  const bars = [
    { k: "Favorabilidad", v: 78 },
    { k: "Liderazgo",     v: 71 },
    { k: "Comunicación",  v: 66 },
    { k: "Objetivos",     v: 74 },
    { k: "eNPS",          v: 42 },
  ];
  const trend = [
    { q: "Q3 2025", v: 68 }, { q: "Q4 2025", v: 71 }, { q: "Q1 2026", v: 74 }, { q: "Q2 2026", v: 78 },
  ];
  const radar = [
    { k: "Feedback",      v: 80 },
    { k: "Autonomía",     v: 72 },
    { k: "Reconocimiento",v: 65 },
    { k: "Aprendizaje",   v: 78 },
    { k: "Colaboración",  v: 82 },
  ];

  const plan = generatePlan(r, pieData, bars);

  const health = 74; // Índice de Salud Organizacional
  const healthTone = health >= 80 ? { bg: "#dcfce7", color: "#166534", label: "🟢" } : health >= 60 ? { bg: "#fef9c3", color: "#854d0e", label: "🟡" } : { bg: "#fee2e2", color: "#991b1b", label: "🔴" };

  const insights = [
    isClima ? "El área Comercial disminuyó un 18% la percepción sobre liderazgo respecto al trimestre anterior." :
    isEvento ? "El 82% de asistentes calificó el evento como “muy positivo”." :
    "La satisfacción con el capacitador aumentó 12 pp respecto al programa anterior.",
    "Marketing mantiene la mayor satisfacción por segundo trimestre consecutivo.",
    "El reconocimiento continúa siendo la dimensión peor valorada.",
    "El 72% de las respuestas negativas provienen de colaboradores con menos de un año.",
  ];

  return (
    <div ref={reportRef} className="space-y-5 rounded-xl border border-border bg-muted/20 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-xl" style={{ background: "#CBB7FF", color: VIOLET }}>
            <Brain className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-bold uppercase tracking-wider">Resumen inteligente</p>
            <p className="text-xs text-muted-foreground">Insights generados automáticamente · dashboard según tipo de encuesta</p>
          </div>
        </div>
        <Button size="sm" variant="outline" className="gap-1.5 print:hidden" onClick={printReport}>
          <Download className="h-3.5 w-3.5" /> Descargar PDF
        </Button>
      </div>

      {/* KPI principal HUMA */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 p-4"
        style={{ background: healthTone.bg, borderColor: healthTone.color }}>
        <div className="flex items-center gap-3">
          <div className="grid h-12 w-12 place-items-center rounded-xl text-xl" style={{ background: "#fff", color: healthTone.color }}>
            <Activity className="h-6 w-6" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: healthTone.color }}>Índice de Salud Organizacional · HUMA</p>
            <p className="text-4xl font-black" style={{ color: healthTone.color }}>{healthTone.label} {health}<span className="text-lg opacity-70"> /100</span></p>
          </div>
        </div>
        <p className="max-w-sm text-xs" style={{ color: healthTone.color }}>
          Combina participación, favorabilidad, eNPS y estabilidad organizacional. 80-100 saludable · 60-79 atención · 0-59 crítico.
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
        {[
          { l: "Participación",   v: `${Math.round(r.responses / r.total * 100)}%`, s: `${r.responses}/${r.total}` },
          { l: "Respuestas",      v: r.responses, s: `de ${r.total}` },
          { l: "Puntaje promedio",v: "8.4", s: "/10" },
          { l: "Favorabilidad",   v: "78%", s: "+4 pp vs. anterior" },
          { l: "Neutras",         v: "14%", s: "" },
          { l: "Desfavorables",   v: "8%", s: "" },
        ].map((k) => (
          <div key={k.l} className="rounded-lg border border-border bg-card p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{k.l}</p>
            <p className="mt-1 text-2xl font-black">{k.v}</p>
            <p className="text-[11px] text-muted-foreground">{k.s}</p>
          </div>
        ))}
      </div>

      <div className="rounded-lg border border-border bg-card p-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Insights inteligentes</p>
        <ul className="space-y-1.5 text-sm">
          {insights.map((t, i) => <li key={i} className="flex gap-2"><Zap className="mt-0.5 h-3.5 w-3.5 text-primary" />{t}</li>)}
        </ul>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-border bg-card p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Participación por área</p>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={pieData} dataKey="v" nameKey="name" innerRadius={40} outerRadius={80} paddingAngle={2}>
                  {pieData.map((p, i) => <Cell key={i} fill={p.color} />)}
                </Pie>
                <Legend iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Indicadores clave</p>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bars}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="k" fontSize={10} />
                <YAxis fontSize={10} />
                <Tooltip />
                <Bar dataKey="v" fill={VIOLET} radius={[6,6,0,0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Evolución</p>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trend}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="q" fontSize={10} />
                <YAxis fontSize={10} />
                <Tooltip />
                <Line type="monotone" dataKey="v" stroke={TURQ} strokeWidth={3} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {isCap ? "Radar de competencias" : "Perfil de la organización"}
          </p>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radar}>
                <PolarGrid />
                <PolarAngleAxis dataKey="k" fontSize={10} />
                <PolarRadiusAxis fontSize={9} />
                <Radar dataKey="v" stroke={VIOLET} fill={VIOLET} fillOpacity={0.35} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="space-y-4 rounded-xl border-2 p-5" style={{ borderColor: VIOLET, background: "linear-gradient(135deg, #FFFFFF 0%, #F7F5EE 100%)" }}>
        <div className="flex items-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-xl text-white" style={{ background: VIOLET }}>
            <Lightbulb className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-bold uppercase tracking-wider" style={{ color: VIOLET }}>Plan de acción — generado por IA</p>
            <p className="text-xs text-muted-foreground">Recomendaciones derivadas de las dimensiones y áreas con menor puntaje</p>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-card p-4">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <Target className="h-3.5 w-3.5" style={{ color: VIOLET }} /> Plan general
          </p>
          <ul className="space-y-1.5 text-sm">
            {plan.general.map((t, i) => (
              <li key={i} className="flex gap-2">
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: VIOLET }} />
                {t}
              </li>
            ))}
          </ul>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {plan.byArea.map((a) => (
            <div key={a.area} className="rounded-lg border border-border bg-card p-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider" style={{ color: TURQ }}>
                Plan por área · {a.area}
              </p>
              <ul className="space-y-1.5 text-sm">
                {a.items.map((t, i) => (
                  <li key={i} className="flex gap-2">
                    <Zap className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: TURQ }} />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-lg border border-border bg-card p-3">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Comentarios destacados</p>
        <ul className="space-y-2 text-sm">
          <li className="rounded-md bg-muted/40 p-2">"El clima en el equipo mejoró notablemente este trimestre."</li>
          <li className="rounded-md bg-muted/40 p-2">"Las conversaciones de feedback son cada vez más frecuentes."</li>
          <li className="rounded-md bg-muted/40 p-2">"Nos gustaría más claridad en los objetivos anuales."</li>
        </ul>
      </div>
    </div>
  );
}

function Surveys() {
  const [tab, setTab] = useState<"plantillas" | "resultados">("plantillas");
  const [cats, setCats] = useState<SurveyCategory[]>(DEFAULT_CATEGORIES);
  const [launched, setLaunched] = useState<LaunchedSurvey[]>([]);
  useEffect(() => { setCats(readCategories()); setLaunched(readLaunched()); }, []);
  const [openCat, setOpenCat] = useState<string>(DEFAULT_CATEGORIES[0].id);
  const [dialog, setDialog] = useState<{ mode: "view" | "edit" | "create"; template?: SurveyTemplate; categoryId?: string } | null>(null);
  const [launching, setLaunching] = useState<SurveyTemplate | null>(null);
  const [query, setQuery] = useState("");

  const store = usePeopleStore();
  const people = useMemo(() => payrollModel(store, new Date().toLocaleDateString("sv-SE")).active, [store]);
  const peopleAreas = useMemo(() => Array.from(new Set(people.map((p) => p.dept))).sort(), [people]);
  const countFor = (area: string) => (area === "Toda la empresa" ? people.length : people.filter((p) => p.dept === area).length);
  const categoryOf = (templateId: string) => cats.find((c) => c.templates.some((t) => t.id === templateId))?.id ?? cats[0]?.id ?? "";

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
    const item: LaunchedSurvey = { id: `L-${Date.now()}`, templateId: launching.id, name, categoryId: categoryOf(launching.id), area, recipients: countFor(area), launchedAt: new Date().toISOString(), closesAt };
    const next = [item, ...launched];
    setLaunched(next);
    writeLaunched(next);
    setLaunching(null);
    setTab("resultados");
    toast.success(`Encuesta enviada a ${item.recipients} personas`, { description: `Se puede responder hasta el ${closesAt.split("-").reverse().join("/")}.` });
  };
  const closeSurvey = (id: string) => {
    const next = launched.filter((l) => l.id !== id);
    setLaunched(next);
    writeLaunched(next);
    toast.success("Encuesta cerrada");
  };

  // Resultados
  const [fYear, setFYear] = useState("all");
  const [fType, setFType] = useState("all");
  const [fArea, setFArea] = useState("all");
  const [analyzed, setAnalyzed] = useState<string | null>(null);

  const years = useMemo(() => Array.from(new Set(RESULTS.map((r) => r.year))).sort((a,b) => b-a), []);
  const types = useMemo(() => Array.from(new Set(RESULTS.map((r) => r.type))).sort(), []);
  const areas = useMemo(() => Array.from(new Set(RESULTS.map((r) => r.area))).sort(), []);

  const filteredResults = useMemo(() => RESULTS.filter((r) =>
    (fYear === "all" || String(r.year) === fYear) &&
    (fType === "all" || r.type === fType) &&
    (fArea === "all" || r.area === fArea) &&
    (!query.trim() || [r.name, r.type, r.area].join(" ").toLowerCase().includes(query.trim().toLowerCase()))
  ), [fYear, fType, fArea, query]);

  const downloadCsv = (r: SurveyResult) => {
    const csv = `Encuesta,Tipo,Área,Año,Respuestas,Total\n"${r.name}","${r.type}","${r.area}",${r.year},${r.responses},${r.total}`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${r.name.toLowerCase().replace(/\s+/g,"-")}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageTitle>ENCUESTAS</PageTitle>
        <Button className="gap-1.5" onClick={() => setDialog({ mode: "create", categoryId: openCat || cats[0]?.id })}><Plus className="h-4 w-4" /> Crear nueva encuesta</Button>
      </div>

      {/* Tabs */}
      <div className="inline-flex rounded-2xl border border-border bg-card p-1.5 shadow-sm">
        {([
          { key: "plantillas", label: "Plantillas disponibles", Icon: FileText, color: VIOLET },
          { key: "resultados", label: "Resultados",             Icon: TrendingUp, color: TURQ },
        ] as const).map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                "inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-all",
                active ? "text-white shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
              style={active ? { background: t.color } : undefined}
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
              <SelectTrigger className="w-[140px]"><SelectValue placeholder="Año" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los años</SelectItem>
                {years.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={fType} onValueChange={setFType}>
              <SelectTrigger className="w-[180px]"><SelectValue placeholder="Tipo" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los tipos</SelectItem>
                {types.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={fArea} onValueChange={setFArea}>
              <SelectTrigger className="w-[200px]"><SelectValue placeholder="Área" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas las áreas</SelectItem>
                {areas.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
              </SelectContent>
            </Select>
            <div className="relative min-w-[200px] flex-1">
              <Input placeholder="Buscar encuesta…" className="pl-3" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar encuesta" />
            </div>
          </Card>

          {launched.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">En curso</p>
              {launched.map((l) => (
                <Card key={l.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold">{l.name}</p>
                      <Badge className="bg-lima text-ciruela hover:bg-lima">En curso</Badge>
                      <Badge variant="outline">{l.area}</Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      0/{l.recipients} respuestas · Lanzada el {new Date(l.launchedAt).toLocaleDateString("es-AR")} · Cierra el {l.closesAt.split("-").reverse().join("/")}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => closeSurvey(l.id)}>Cerrar encuesta</Button>
                </Card>
              ))}
              <p className="pt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Finalizadas</p>
            </div>
          )}
          <div className="space-y-3">
            {filteredResults.map((r) => {
              const isOpen = analyzed === r.id;
              const pct = Math.round(r.responses / r.total * 100);
              return (
                <Card key={r.id} className="overflow-hidden p-0">
                  <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold">{r.name}</p>
                        <Badge variant="secondary">{r.type}</Badge>
                        <Badge variant="outline">{r.area}</Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {r.responses}/{r.total} respuestas ({pct}%) · {r.date}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" className="gap-1.5" onClick={() => downloadCsv(r)}>
                        <Download className="h-3.5 w-3.5" /> Descargar CSV
                      </Button>
                      <Button size="sm" className="gap-1.5" onClick={() => setAnalyzed(isOpen ? null : r.id)}>
                        <Brain className="h-3.5 w-3.5" /> {isOpen ? "Cerrar" : "Analizar resultados"}
                      </Button>
                    </div>
                  </div>
                  {isOpen && (
                    <div className="border-t border-border p-4">
                      <IntelligentAnalysis r={r} />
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
      <LaunchSurveyDialog template={launching} areas={peopleAreas} countFor={countFor} onClose={() => setLaunching(null)} onLaunch={launch} />
    </div>
  );
}
