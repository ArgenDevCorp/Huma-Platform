import { useRef } from "react";
import { toast } from "sonner";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Download,
  FileSpreadsheet,
  MessageSquareQuote,
  Target,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { HumaIsotype } from "@/components/huma-logo";
import { downloadBlob } from "@/lib/file-store";
import { MIN_GROUP, responsesCsv, type analyzeRun } from "@/lib/survey-results";
import { cn } from "@/lib/utils";

type Report = ReturnType<typeof analyzeRun>;

// Colores de lectura: tonos de la paleta HUMA con contraste suficiente sobre blanco.
export const SURVEY_COLORS = { fav: "#3A1747", neu: "#C9BFD3", unf: "#D6457F", line2: "#7254C9" };
const STATUS_STYLE = {
  good: "bg-lima text-ciruela",
  watch: "bg-celeste text-ciruela",
  risk: "bg-rosa text-ciruela",
} as const;
/** Celda del mapa de calor: lima si es fortaleza, celeste si está en zona media, rosa si es foco. */
const heat = (v: number | null) =>
  v === null
    ? "bg-muted/50 text-muted-foreground"
    : v >= 75
      ? "bg-lima text-ciruela"
      : v >= 60
        ? "bg-celeste/60 text-ciruela"
        : "bg-rosa text-ciruela";
const fmtDate = (d: string) => d.split("-").reverse().join("/");

function Section({
  title,
  hint,
  children,
  className,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn("rounded-2xl border border-border bg-card p-5 break-inside-avoid", className)}
    >
      <h3 className="font-display text-base font-extrabold">{title}</h3>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** Barra apilada desfavorable / neutral / favorable (de izquierda a derecha). */
function StackedBar({ fav, neu, unf }: { fav: number; neu: number; unf: number }) {
  const parts = [
    { v: unf, c: SURVEY_COLORS.unf, t: "text-white", l: "Desfavorable" },
    { v: neu, c: SURVEY_COLORS.neu, t: "text-ciruela", l: "Neutral" },
    { v: fav, c: SURVEY_COLORS.fav, t: "text-crema", l: "Favorable" },
  ];
  return (
    <div className="flex h-6 w-full overflow-hidden rounded-md text-[11px] font-semibold">
      {parts.map(
        (p) =>
          p.v > 0 && (
            <div
              key={p.l}
              title={`${p.l}: ${p.v}%`}
              className={cn("grid place-items-center", p.t)}
              style={{ width: `${p.v}%`, background: p.c }}
            >
              {p.v >= 8 ? `${p.v}%` : ""}
            </div>
          ),
      )}
    </div>
  );
}

function LegendRow() {
  return (
    <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
      {[
        ["Desfavorable (1–2)", SURVEY_COLORS.unf],
        ["Neutral (3)", SURVEY_COLORS.neu],
        ["Favorable (4–5)", SURVEY_COLORS.fav],
      ].map(([l, c]) => (
        <span key={l} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: c }} />
          {l}
        </span>
      ))}
    </div>
  );
}

export function SurveyReport({ report }: { report: Report }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const r = report;
  const dimDelta = (name: string) => r.comparison?.dims.find((d) => d.name === name)?.delta;
  const shownAreas = r.areas.filter((a) => a.responses > 0);
  const dimNames = r.dims.map((d) => d.name);

  const printReport = () => {
    const el = ref.current;
    if (!el) return;
    el.classList.add("print-area");
    document.body.dataset.printing = "true";
    const done = () => {
      el.classList.remove("print-area");
      delete document.body.dataset.printing;
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    toast.info('Elegí "Guardar como PDF" en la ventana de impresión.');
    window.print();
  };
  const downloadResponses = () => {
    downloadBlob(
      new Blob(["﻿", responsesCsv(r.run, r.rawResponses)], { type: "text/csv;charset=utf-8" }),
      `${r.run.name.toLowerCase().replace(/[^a-z0-9áéíóúñ]+/gi, "-")}-respuestas.csv`,
    );
    toast.success("Respuestas descargadas en CSV");
  };

  // Preguntas agrupadas por dimensión, en el orden de la encuesta.
  const byDim = r.questions.reduce<Record<string, typeof r.questions>>(
    (acc, q) => ((acc[q.dimension] ??= []).push(q), acc),
    {},
  );

  return (
    <div ref={ref} className="space-y-4">
      {/* Encabezado */}
      <div className="relative overflow-hidden rounded-2xl bg-ciruela p-6 text-crema">
        <HumaIsotype
          variant="negativo"
          className="pointer-events-none absolute right-6 top-6 hidden h-12 w-[4.5rem] sm:block"
        />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-lima">
              Resumen inteligente
            </p>
            <h2 className="mt-1 font-display text-2xl font-extrabold leading-tight text-crema">
              {r.run.name}
            </h2>
            <p className="mt-1 text-sm text-crema/75">
              {r.run.area} · cerró el {fmtDate(r.run.date)} · {r.run.questions.length} preguntas
            </p>
          </div>
          <div className="flex gap-2 print:hidden">
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={downloadResponses}>
              <FileSpreadsheet className="h-3.5 w-3.5" /> Respuestas CSV
            </Button>
            <Button
              size="sm"
              className="gap-1.5 bg-lima text-ciruela hover:bg-lima/90"
              onClick={printReport}
            >
              <Download className="h-3.5 w-3.5" /> Descargar PDF
            </Button>
          </div>
        </div>
        <div className="relative mt-6 flex flex-wrap items-end gap-x-8 gap-y-4">
          <div>
            <p className="text-xs text-crema/75">Favorabilidad general</p>
            <p className="font-display text-6xl font-extrabold leading-none text-crema">
              {r.score}
              <span className="text-2xl text-crema/70">%</span>
            </p>
          </div>
          <div className="pb-1">
            <span
              className={cn(
                "rounded-full px-3 py-1 text-xs font-bold",
                STATUS_STYLE[r.status.tone],
              )}
            >
              {r.status.label}
            </span>
            {r.comparison && (
              <p className="mt-2 flex items-center gap-1 text-xs text-crema/80">
                {r.comparison.delta >= 0 ? (
                  <TrendingUp className="h-3.5 w-3.5 text-lima" />
                ) : (
                  <TrendingDown className="h-3.5 w-3.5 text-rosa" />
                )}
                {r.comparison.delta > 0 ? "+" : ""}
                {r.comparison.delta} pp vs. {r.comparison.name}
              </p>
            )}
          </div>
          <p className="max-w-xs pb-1 text-xs text-crema/70">
            Porcentaje de respuestas 4 o 5 en las preguntas de escala. 75% o más es sólido; menos de
            60%, prioritario.
          </p>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {r.kpis.slice(0, 4).map((k) => (
          <div key={k.label} className="rounded-2xl border border-border bg-card p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {k.label}
            </p>
            <p className="mt-1 font-display text-3xl font-extrabold">{k.value}</p>
            <p className="text-xs text-muted-foreground">{k.hint}</p>
          </div>
        ))}
      </div>

      {/* Insights */}
      <Section
        title="Lo que dicen los datos"
        hint={`Calculado a partir de ${r.responses} respuestas.`}
      >
        <ol className="space-y-2.5">
          {r.insights.map((t, i) => (
            <li key={i} className="flex gap-3 text-sm leading-relaxed">
              <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-lima text-[11px] font-bold text-ciruela">
                {i + 1}
              </span>
              <span>{t}</span>
            </li>
          ))}
        </ol>
      </Section>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        {/* Por dimensión */}
        <Section
          title="Resultado por dimensión"
          hint="Favorabilidad de cada tema, de mayor a menor."
        >
          <ul className="space-y-3">
            {r.dims.map((d) => {
              const delta = dimDelta(d.name);
              return (
                <li key={d.name}>
                  <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium">{d.name}</span>
                    <span className="flex items-baseline gap-2">
                      {delta !== undefined && (
                        <span
                          className={cn(
                            "text-xs font-semibold",
                            delta >= 0 ? "text-ciruela" : "text-destructive",
                          )}
                        >
                          {delta > 0 ? "+" : ""}
                          {delta} pp
                        </span>
                      )}
                      <span className="font-display font-extrabold">{d.fav}%</span>
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${d.fav}%`,
                        background:
                          d.fav >= 75
                            ? SURVEY_COLORS.fav
                            : d.fav >= 60
                              ? SURVEY_COLORS.line2
                              : SURVEY_COLORS.unf,
                      }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>

        {/* NPS / Sí-No / antigüedad */}
        <div className="space-y-4">
          {r.nps.map((n) => (
            <Section
              key={n.id}
              title={
                n.label === "eNPS"
                  ? "eNPS · recomendación como empleador"
                  : "NPS · recomendación del curso"
              }
              hint="Promotores (9–10) menos detractores (0–6)."
            >
              <p className="font-display text-4xl font-extrabold">
                {n.score > 0 ? "+" : ""}
                {n.score}
              </p>
              <div className="mt-3 flex h-6 overflow-hidden rounded-md text-[11px] font-semibold">
                {[
                  { v: n.detractors, c: SURVEY_COLORS.unf, t: "text-white", l: "Detractores" },
                  { v: n.passives, c: SURVEY_COLORS.neu, t: "text-ciruela", l: "Pasivos" },
                  { v: n.promoters, c: SURVEY_COLORS.fav, t: "text-crema", l: "Promotores" },
                ].map(
                  (p) =>
                    p.v > 0 && (
                      <div
                        key={p.l}
                        title={`${p.l}: ${p.v}%`}
                        className={cn("grid place-items-center", p.t)}
                        style={{ width: `${p.v}%`, background: p.c }}
                      >
                        {p.v >= 10 ? `${p.v}%` : ""}
                      </div>
                    ),
                )}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {n.detractors}% detractores · {n.passives}% pasivos · {n.promoters}% promotores
              </p>
            </Section>
          ))}
          {r.yesNo.map((y) => (
            <Section key={y.id} title={y.text}>
              <p className="font-display text-4xl font-extrabold">
                {y.yes}%
                <span className="ml-2 text-sm font-normal text-muted-foreground">
                  respondió que sí
                </span>
              </p>
            </Section>
          ))}
          {r.tenureGroups.some((g) => g.fav !== null) && (
            <Section
              title="Según antigüedad"
              hint={`Grupos con menos de ${MIN_GROUP} respuestas no se muestran.`}
            >
              <ul className="space-y-2 text-sm">
                {r.tenureGroups.map((g) => (
                  <li key={g.name} className="flex items-center gap-3">
                    <span className="w-28 shrink-0 text-muted-foreground">{g.name}</span>
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted">
                      {g.fav !== null && (
                        <div
                          className="h-full rounded-full bg-ciruela"
                          style={{ width: `${g.fav}%` }}
                        />
                      )}
                    </div>
                    <span className="w-10 text-right font-semibold">
                      {g.fav === null ? "—" : `${g.fav}%`}
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      </div>

      {/* Por pregunta */}
      <Section title="Resultado por pregunta" hint="Distribución de respuestas en cada afirmación.">
        <LegendRow />
        <div className="mt-4 space-y-5">
          {Object.entries(byDim).map(([dim, qs]) => (
            <div key={dim}>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {dim}
              </p>
              <ul className="space-y-3">
                {qs.map((q) => (
                  <li
                    key={q.id}
                    className="grid gap-1.5 md:grid-cols-[1fr_minmax(220px,40%)] md:items-center md:gap-4"
                  >
                    <p className="text-sm">
                      {q.text}{" "}
                      <span className="text-xs text-muted-foreground">· prom. {q.mean}</span>
                    </p>
                    <StackedBar fav={q.fav} neu={q.neu} unf={q.unf} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      {/* Mapa de calor por área */}
      {shownAreas.length > 1 && (
        <Section
          title="Mapa por área"
          hint={`Favorabilidad por área y dimensión. Lima: fortaleza (75%+) · celeste: atención (60–74%) · rosa: foco (<60%). Áreas con menos de ${MIN_GROUP} respuestas no se muestran para cuidar el anonimato.`}
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-separate border-spacing-1 text-xs">
              <thead>
                <tr>
                  <th className="text-left font-semibold text-muted-foreground">Área</th>
                  <th className="font-semibold text-muted-foreground">Particip.</th>
                  <th className="font-semibold text-muted-foreground">General</th>
                  {dimNames.length > 1 &&
                    dimNames.map((d) => (
                      <th key={d} className="font-semibold text-muted-foreground">
                        {d}
                      </th>
                    ))}
                </tr>
              </thead>
              <tbody>
                {shownAreas.map((a) => (
                  <tr key={a.name}>
                    <td className="whitespace-nowrap pr-2 text-sm font-medium">{a.name}</td>
                    <td className="text-center text-muted-foreground">{a.participation}%</td>
                    <td className={cn("rounded-md py-2 text-center font-bold", heat(a.fav))}>
                      {a.fav === null ? "—" : `${a.fav}%`}
                    </td>
                    {dimNames.length > 1 &&
                      dimNames.map((d) => (
                        <td
                          key={d}
                          className={cn(
                            "rounded-md py-2 text-center font-semibold",
                            heat(a.dims[d] ?? null),
                          )}
                        >
                          {a.dims[d] == null ? "—" : `${a.dims[d]}%`}
                        </td>
                      ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {/* Evolución */}
      {r.trend.length > 1 && (
        <Section title="Evolución" hint="Ediciones anteriores de la misma encuesta.">
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={r.trend} margin={{ left: -10, right: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis
                  dataKey="name"
                  fontSize={11}
                  stroke="var(--muted-foreground)"
                  tickFormatter={(v: string) => v.replace(/^.*· /, "")}
                />
                <YAxis fontSize={11} stroke="var(--muted-foreground)" unit="%" domain={[0, 100]} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line
                  type="monotone"
                  dataKey="fav"
                  name="Favorabilidad"
                  stroke={SURVEY_COLORS.fav}
                  strokeWidth={3}
                  dot={{ r: 4 }}
                />
                <Line
                  type="monotone"
                  dataKey="participation"
                  name="Participación"
                  stroke={SURVEY_COLORS.line2}
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Section>
      )}

      {/* Comentarios */}
      {r.comments.some((c) => c.total > 0) && (
        <Section title="Qué dijeron" hint="Los temas más repetidos en las respuestas abiertas.">
          <div className="grid gap-4 md:grid-cols-2">
            {r.comments
              .filter((c) => c.total > 0)
              .map((c) => (
                <div key={c.id}>
                  <p className="text-sm font-semibold">{c.question}</p>
                  <p className="text-xs text-muted-foreground">{c.total} comentarios</p>
                  <ul className="mt-2 space-y-2">
                    {c.top.map((t) => (
                      <li
                        key={t.text}
                        className={cn(
                          "flex gap-2 rounded-xl p-3 text-sm",
                          c.tone === "valora" ? "bg-lima/25" : "bg-rosa/20",
                        )}
                      >
                        <MessageSquareQuote className="mt-0.5 h-4 w-4 shrink-0 text-ciruela/70" />
                        <span className="flex-1">“{t.text}”</span>
                        {t.count > 1 && (
                          <span className="shrink-0 text-xs font-semibold text-muted-foreground">
                            ×{t.count}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
          </div>
        </Section>
      )}

      {/* Plan de acción */}
      <section className="rounded-2xl border-2 border-ciruela bg-card p-5 break-inside-avoid">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-ciruela text-lima">
            <Target className="h-4 w-4" />
          </span>
          <div>
            <h3 className="font-display text-base font-extrabold">Plan de acción sugerido</h3>
            <p className="text-xs text-muted-foreground">
              Basado en las dimensiones y áreas con menor favorabilidad.
            </p>
          </div>
        </div>
        <ol className="mt-4 space-y-3">
          {[
            ...r.plan.general.map((p) => ({ tag: p.focus, text: p.action })),
            ...r.plan.areas.map((p) => ({ tag: `${p.area} · ${p.focus}`, text: p.action })),
            { tag: "Cierre del ciclo", text: r.plan.closing },
          ].map((p, i) => (
            <li key={i} className="flex gap-3">
              <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-lima text-xs font-bold text-ciruela">
                {i + 1}
              </span>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {p.tag}
                </p>
                <p className="text-sm leading-relaxed">{p.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <p className="text-center text-[11px] text-muted-foreground">
        Respuestas de demostración generadas a partir de la nómina · los resultados se calculan con
        esas respuestas.
      </p>
    </div>
  );
}
