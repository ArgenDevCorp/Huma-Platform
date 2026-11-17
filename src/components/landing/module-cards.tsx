import { useState } from "react";
import { HandUnderline } from "@/components/brand";
import { BarChart3, CalendarDays, ChevronDown, ClipboardCheck, FileSignature, FolderOpen, LogOut, Mail, MessageSquareText, Users, type LucideIcon } from "lucide-react";

export type ModuleItem = {
  icon: LucideIcon;
  name: string;
  /** Bajada corta debajo del nombre. */
  subtitle?: string;
  question: string;
  solution: string;
  highlight?: string;
  preview: string[];
  tint: string;
};

export const MODULES: ModuleItem[] = [
  {
    icon: ClipboardCheck,
    name: "Onboarding",
    question: "¿Cada nuevo ingreso implica mil tareas y mensajes para coordinar?",
    solution:
      "Con HUMA organizás todo el proceso de onboarding en un solo lugar, desde el preboarding hasta los primeros meses del colaborador.",
    preview: ["Pre-boarding", "Día 1", "Primera semana", "Seguimiento"],
    tint: "#FF9EC7",
  },
  {
    icon: Users,
    name: "Base de colaboradores",
    question: "¿Tenés información de tus colaboradores repartida en distintos archivos?",
    solution:
      "Centralizá la información de tu equipo y accedé rápidamente a la nómina actual, históricos, bajas y próximos ingresos.",
    preview: ["Colaboradores actuales", "Próximos ingresos", "Bajas", "Historial"],
    tint: "#E8FD65",
  },
  {
    icon: FolderOpen,
    name: "Legajos",
    question: "¿Todavía buscás documentos de colaboradores entre carpetas y archivos?",
    solution:
      "Centralizá los legajos y documentos de cada persona en un único lugar, organizados y fáciles de encontrar.",
    preview: ["Personal", "Laboral", "Compensaciones", "Recibos"],
    tint: "#E8FD65",
  },
  {
    icon: FileSignature,
    name: "Documentos",
    question: "¿Enviar, firmar y guardar documentos todavía requiere varios pasos?",
    solution:
      "Gestioná documentos, firmas y archivado desde HUMA y mantené cada documento automáticamente asociado al legajo correspondiente.",
    preview: ["Enviar a firma", "Pendientes", "Firmados", "Archivado automático"],
    tint: "#FF9EC7",
  },
  {
    icon: LogOut,
    name: "Offboarding",
    question: "¿Una baja implica acordarte de todo lo que hay que hacer?",
    solution:
      "Las despedidas ya son difíciles. Desde HUMA nos ocupamos de organizar el proceso de salida mediante tareas, responsables y seguimiento para que nada quede pendiente.",
    preview: ["Comunicación", "Devolución de equipos", "Documentación final"],
    tint: "#FF9EC7",
  },
  {
    icon: CalendarDays,
    name: "Calendarios",
    question: "¿Te enterás tarde de cumpleaños, aniversarios o ingresos?",
    solution:
      "Cumpleaños, aniversarios e ingresos se organizan solos. El saludo sale a tiempo, siempre.",
    preview: ["Cumpleaños", "Aniversarios", "Ingresos", "Egresos"],
    tint: "#E8FD65",
  },
  {
    icon: BarChart3,
    name: "Analytics",
    question: "¿Tenés datos de personas pero te cuesta convertirlos en información útil?",
    solution:
      "Transformá los datos de tu equipo en información clara, métricas e insights que te permitan tomar decisiones basadas en datos y entender la evolución de tu organización.",
    preview: ["Rotación", "Ingresos y bajas", "Evolución de nómina"],
    tint: "#FF9EC7",
  },
  {
    icon: MessageSquareText,
    name: "Encuestas",
    question: "¿Hacés encuestas pero después cuesta interpretar todos los resultados?",
    solution:
      "Creá encuestas, analizá resultados y obtené insights inteligentes por área, dimensión y período.",
    highlight: "Resumen e insights generados con IA",
    preview: ["Pulso", "Clima", "Capacitaciones", "Eventos"],
    tint: "#FF9EC7",
  },
  {
    icon: Mail,
    name: "Plantillas",
    question: "¿RRHH pierde tiempo redactando siempre los mismos mails?",
    solution:
      "Creá y reutilizá plantillas de comunicación para onboarding, cumpleaños, aniversarios, encuestas, eventos y mucho más.",
    preview: ["Bienvenida", "Cumpleaños", "Documentación", "Encuestas"],
    tint: "#E8FD65",
  },
];

export function ModuleCard({ m }: { m: ModuleItem }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="group relative flex flex-col overflow-hidden rounded-3xl border border-border bg-card p-4 transition-transform duration-300 hover:-translate-y-0.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {/* Ícono ciruela sobre un color de la paleta, como en el mosaico del brief */}
          <span className="grid h-10 w-10 place-items-center rounded-2xl text-ciruela" style={{ background: m.tint }}>
            <m.icon className="h-5 w-5" />
          </span>
          <h3 className="mt-3 text-xl text-foreground">{m.name}</h3>
          {m.subtitle && <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ciruela/70">{m.subtitle}</p>}
          <p className="mt-1 text-sm leading-snug text-muted-foreground">{m.question}</p>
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
          <HandUnderline className="mb-2 h-2 w-16 text-rosa" width={2.5} />
          <p className="text-sm leading-relaxed text-foreground/90">{m.solution}</p>
          {m.highlight ? (
            <p className="mt-3 inline-flex items-center gap-2 rounded-none bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
              {m.highlight}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
