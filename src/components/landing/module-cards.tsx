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
    emoji: "🚀",
    name: "Onboarding",
    question: "¿Entra una persona nueva y tenés mil cosas para coordinar?",
    solution:
      "HUMA organiza todo el proceso de onboarding en un checklist, desde el pre-boarding hasta el seguimiento de los primeros meses.",
    preview: ["Pre-boarding", "Día 1", "Primera semana", "Seguimiento"],
    tint: "#E9D5FF",
  },
  {
    emoji: "👥",
    name: "Nómina",
    question: "¿Tenés la información de tus colaboradores repartida en distintos archivos?",
    solution:
      "Centralizá la información de tu equipo y accedé rápidamente a colaboradores actuales, bajas e historial de empleados.",
    preview: ["Colaboradores actuales", "Próximos ingresos", "Bajas", "Historial"],
    tint: "#dbf4d6",
  },
  {
    emoji: "📁",
    name: "Legajos",
    question: "¿Todavía buscás documentación de empleados entre carpetas y archivos?",
    solution:
      "Centralizá la documentación de cada colaborador en un legajo digital organizado y fácil de consultar.",
    preview: ["Personal", "Laboral", "Compensaciones", "Recibos"],
    tint: "#F6E7A1",
  },
  {
    emoji: "📄",
    name: "Documentos",
    question: "¿Necesitás enviar, firmar y encontrar documentos sin perder tiempo?",
    solution:
      "Gestioná documentos desde HUMA y archivá automáticamente los documentos firmados dentro del Legajo correspondiente.",
    preview: ["Enviar a firma", "Pendientes", "Firmados", "Archivado automático"],
    tint: "#c9eef9",
  },
  {
    emoji: "👋",
    name: "Offboarding",
    question: "¿Las bajas dependen de recordar una lista interminable de tareas?",
    solution:
      "HUMA organiza el proceso de salida, desde la comunicación de la baja hasta la devolución de equipos y documentación final.",
    preview: ["Comunicación", "Devolución de equipos", "Documentación final"],
    tint: "#f6d0cc",
  },
  {
    emoji: "📅",
    name: "Calendarios",
    question: "¿Te enterás tarde de los cumpleaños, aniversarios o ingresos?",
    solution:
      "Con HUMA, el calendario organiza automáticamente los eventos importantes del equipo y te permite generar acciones desde cada evento.",
    preview: ["Cumpleaños", "Aniversarios", "Ingresos", "Egresos"],
    tint: "#dbf4d6",
  },
  {
    emoji: "📊",
    name: "Analytics",
    question: "¿Tenés datos de RRHH pero no sabés qué está pasando realmente con tu equipo?",
    solution:
      "Transformá los datos de personas en información accionable. Analizá nómina, rotación, bajas, ingresos y evolución para tomar mejores decisiones.",
    preview: ["Rotación", "Ingresos y bajas", "Evolución de nómina"],
    tint: "#E9D5FF",
  },
  {
    emoji: "💬",
    name: "Encuestas",
    question: "¿Hacés encuestas pero después terminás con otro Excel lleno de respuestas?",
    solution:
      "Creá encuestas, analizá resultados y obtené insights inteligentes para entender qué está pasando en cada área de tu organización.",
    highlight: "Resumen e insights generados con IA",
    preview: ["Pulso", "Clima", "Capacitaciones", "Eventos"],
    tint: "#9de5de",
  },
  {
    emoji: "✉️",
    name: "Plantillas",
    question: "¿Cuánto tiempo pierde RRHH redactando los mismos mails una y otra vez?",
    solution:
      "Centralizá tus comunicaciones y reutilizá plantillas personalizables para onboarding, cumpleaños, aniversarios, encuestas, documentación y más.",
    preview: ["Bienvenida", "Cumpleaños", "Documentación", "Encuestas"],
    tint: "#F6E7A1",
  },
];

export function ModuleCard({ m }: { m: ModuleItem }) {
  const [open, setOpen] = useState(false);
  return (
    <div
      className="group relative overflow-hidden rounded-[1.75rem] border border-border/50 bg-card/80 backdrop-blur-sm transition-all duration-500 hover:-translate-y-1 hover:border-primary/40 hover:shadow-[0_24px_60px_-28px_rgba(110,27,135,0.45)]"
    >
      <div
        className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full opacity-30 blur-2xl transition-all duration-700 group-hover:scale-125"
        style={{ background: m.tint }}
      />
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="relative flex w-full items-start gap-4 p-6 text-left"
      >
        <span
          className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-2xl"
          style={{ backgroundColor: `${m.tint}cc` }}
        >
          {m.emoji}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xl font-black uppercase tracking-tight text-foreground">
            {m.name}
          </span>
          <span className="mt-1.5 block text-sm leading-relaxed text-muted-foreground">
            {m.question}
          </span>
        </span>
        <ChevronDown
          className={`mt-1 h-5 w-5 shrink-0 text-primary transition-transform duration-300 ${open ? "rotate-180" : ""}`}
        />
      </button>

      <div
        className={`grid transition-all duration-500 ease-out ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
      >
        <div className="overflow-hidden">
          <div className="border-t border-border/50 px-6 py-5">
            <p className="text-sm leading-relaxed text-foreground/90">{m.solution}</p>
            {m.highlight ? (
              <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary">
                ✨ {m.highlight}
              </p>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-2">
              {m.preview.map((p) => (
                <span
                  key={p}
                  className="rounded-full border border-border/60 bg-secondary/60 px-3 py-1 text-[11px] font-medium text-muted-foreground"
                >
                  {p}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
