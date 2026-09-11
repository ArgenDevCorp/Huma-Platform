import { useState } from "react";
import { ChevronDown } from "lucide-react";

export type ModuleItem = {
  emoji: string;
  name: string;
  question: string;
  solution: string;
  highlight?: string;
  preview: string[];
  tint: string;
};

export const MODULES: ModuleItem[] = [
  {
    emoji: "📋",
    name: "Onboarding",
    question: "¿Cada nuevo ingreso implica mil tareas y mensajes para coordinar?",
    solution:
      "Con HUMA organizás todo el proceso de onboarding en un solo lugar, desde el preboarding hasta los primeros meses del colaborador.",
    preview: ["Pre-boarding", "Día 1", "Primera semana", "Seguimiento"],
    tint: "#E9D5FF",
  },
  {
    emoji: "👥",
    name: "Nómina",
    question: "¿Tenés información de tus colaboradores repartida en distintos archivos?",
    solution:
      "Centralizá la información de tu equipo y accedé rápidamente a la nómina actual, históricos, bajas y próximos ingresos.",
    preview: ["Colaboradores actuales", "Próximos ingresos", "Bajas", "Historial"],
    tint: "#dbf4d6",
  },
  {
    emoji: "📁",
    name: "Legajos",
    question: "¿Todavía buscás documentos de colaboradores entre carpetas y archivos?",
    solution:
      "Centralizá los legajos y documentos de cada persona en un único lugar, organizados y fáciles de encontrar.",
    preview: ["Personal", "Laboral", "Compensaciones", "Recibos"],
    tint: "#F6E7A1",
  },
  {
    emoji: "📄",
    name: "Documentos",
    question: "¿Enviar, firmar y guardar documentos todavía requiere varios pasos?",
    solution:
      "Gestioná documentos, firmas y archivado desde HUMA y mantené cada documento automáticamente asociado al legajo correspondiente.",
    preview: ["Enviar a firma", "Pendientes", "Firmados", "Archivado automático"],
    tint: "#c9eef9",
  },
  {
    emoji: "🚪",
    name: "Offboarding",
    question: "¿Una baja implica acordarte de todo lo que hay que hacer?",
    solution:
      "HUMA organiza el proceso de salida mediante tareas, responsables y seguimiento para que nada quede pendiente.",
    preview: ["Comunicación", "Devolución de equipos", "Documentación final"],
    tint: "#f6d0cc",
  },
  {
    emoji: "📅",
    name: "Calendarios",
    question: "¿Te enterás tarde de cumpleaños, aniversarios o ingresos?",
    solution:
      "HUMA organiza automáticamente los eventos importantes del equipo y permite generar acciones desde el calendario.",
    preview: ["Cumpleaños", "Aniversarios", "Ingresos", "Egresos"],
    tint: "#dbf4d6",
  },
  {
    emoji: "📊",
    name: "Analytics",
    question: "¿Tenés datos de personas pero te cuesta convertirlos en información útil?",
    solution:
      "Transformá los datos de tu equipo en información clara, métricas e insights que te permitan tomar decisiones basadas en datos y entender la evolución de tu organización.",
    preview: ["Rotación", "Ingresos y bajas", "Evolución de nómina"],
    tint: "#E9D5FF",
  },
  {
    emoji: "📝",
    name: "Encuestas",
    question: "¿Hacés encuestas pero después cuesta interpretar todos los resultados?",
    solution:
      "Creá encuestas, analizá resultados y obtené insights inteligentes por área, dimensión y período.",
    highlight: "Resumen e insights generados con IA",
    preview: ["Pulso", "Clima", "Capacitaciones", "Eventos"],
    tint: "#9de5de",
  },
  {
    emoji: "✉️",
    name: "Plantillas",
    question: "¿RRHH pierde tiempo redactando siempre los mismos mails?",
    solution:
      "Creá y reutilizá plantillas de comunicación para onboarding, cumpleaños, aniversarios, encuestas, eventos y mucho más.",
    preview: ["Bienvenida", "Cumpleaños", "Documentación", "Encuestas"],
    tint: "#F6E7A1",
  },
];

export function ModuleCard({ m }: { m: ModuleItem }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="group relative flex flex-col overflow-hidden rounded-2xl border border-border/50 bg-card p-5 transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg">
      <div className="absolute inset-x-0 top-0 h-1" style={{ background: m.tint }} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="text-2xl leading-none">{m.emoji}</span>
          <h3 className="mt-3 text-lg uppercase tracking-tight text-foreground">{m.name}</h3>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{m.question}</p>
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-label={open ? `Ocultar detalle de ${m.name}` : `Ver detalle de ${m.name}`}
          onClick={() => setOpen((v) => !v)}
          className="mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-full border border-border/70 text-muted-foreground transition-all hover:border-primary/50 hover:text-primary"
        >
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </div>

      {open && (
        <div className="mt-4 border-t border-border/50 pt-3">
          <p className="text-sm leading-relaxed text-foreground/90">{m.solution}</p>
          {m.highlight ? (
            <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
              ✨ {m.highlight}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
