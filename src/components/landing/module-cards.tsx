import { useState } from "react";
import { CARD } from "@/components/landing/section-header";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import {
  BarChart3,
  CalendarDays,
  ChevronDown,
  ClipboardCheck,
  FileSignature,
  FolderOpen,
  LogOut,
  Mail,
  MessageSquareText,
  Users,
  type LucideIcon,
} from "lucide-react";

export type ModuleItem = {
  icon: LucideIcon;
  /** Stable identifier (also the React key). */
  id: ModuleId;
  nameKey: string;
  /** Short subtitle below the name. */
  subtitleKey?: string;
  questionKey: string;
  solutionKey: string;
  highlightKey?: string;
  preview: string[];
  tint: string;
};

type ModuleId =
  | "onboarding"
  | "employees"
  | "records"
  | "documents"
  | "offboarding"
  | "calendars"
  | "analytics"
  | "surveys"
  | "templates";

export const MODULES: ModuleItem[] = [
  {
    icon: ClipboardCheck,
    id: "onboarding",
    nameKey: "landing.modules.onboarding.name",
    questionKey: "landing.modules.onboarding.question",
    solutionKey: "landing.modules.onboarding.solution",
    preview: ["Pre-boarding", "Día 1", "Primera semana", "Seguimiento"],
    tint: "#FF9EC7",
  },
  {
    icon: Users,
    id: "employees",
    nameKey: "landing.modules.employees.name",
    questionKey: "landing.modules.employees.question",
    solutionKey: "landing.modules.employees.solution",
    preview: ["Colaboradores actuales", "Próximos ingresos", "Bajas", "Historial"],
    tint: "#E8FD65",
  },
  {
    icon: FolderOpen,
    id: "records",
    nameKey: "landing.modules.records.name",
    questionKey: "landing.modules.records.question",
    solutionKey: "landing.modules.records.solution",
    preview: ["Personal", "Laboral", "Compensaciones", "Recibos"],
    tint: "#E8FD65",
  },
  {
    icon: FileSignature,
    id: "documents",
    nameKey: "landing.modules.documents.name",
    questionKey: "landing.modules.documents.question",
    solutionKey: "landing.modules.documents.solution",
    preview: ["Enviar a firma", "Pendientes", "Firmados", "Archivado automático"],
    tint: "#FF9EC7",
  },
  {
    icon: LogOut,
    id: "offboarding",
    nameKey: "landing.modules.offboarding.name",
    questionKey: "landing.modules.offboarding.question",
    solutionKey: "landing.modules.offboarding.solution",
    preview: ["Comunicación", "Devolución de equipos", "Documentación final"],
    tint: "#FF9EC7",
  },
  {
    icon: CalendarDays,
    id: "calendars",
    nameKey: "landing.modules.calendars.name",
    questionKey: "landing.modules.calendars.question",
    solutionKey: "landing.modules.calendars.solution",
    preview: ["Cumpleaños", "Aniversarios", "Ingresos", "Egresos"],
    tint: "#E8FD65",
  },
  {
    icon: BarChart3,
    id: "analytics",
    nameKey: "landing.modules.analytics.name",
    questionKey: "landing.modules.analytics.question",
    solutionKey: "landing.modules.analytics.solution",
    preview: ["Rotación", "Ingresos y bajas", "Evolución de nómina"],
    tint: "#FF9EC7",
  },
  {
    icon: MessageSquareText,
    id: "surveys",
    nameKey: "landing.modules.surveys.name",
    questionKey: "landing.modules.surveys.question",
    solutionKey: "landing.modules.surveys.solutionAuto",
    highlightKey: "landing.modules.surveys.highlightAuto",
    preview: ["Pulso", "Clima", "Capacitaciones", "Eventos"],
    tint: "#FF9EC7",
  },
  {
    icon: Mail,
    id: "templates",
    nameKey: "landing.modules.templates.name",
    questionKey: "landing.modules.templates.question",
    solutionKey: "landing.modules.templates.solution",
    preview: ["Bienvenida", "Cumpleaños", "Documentación", "Encuestas"],
    tint: "#E8FD65",
  },
];

export function ModuleCard({ m }: { m: ModuleItem }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const name = t(m.nameKey);
  return (
    <div
      className={cn(
        "group relative flex flex-col overflow-hidden p-5 transition-colors hover:border-ciruela/40",
        CARD,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="grid h-10 w-10 place-items-center bg-rosa text-ciruela">
            <m.icon className="h-5 w-5" />
          </span>
          <h3 className="mt-3 text-xl text-foreground">{name}</h3>
          {m.subtitleKey && (
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ciruela/70">
              {t(m.subtitleKey)}
            </p>
          )}
          <p className="mt-1 text-sm leading-snug text-muted-foreground">{t(m.questionKey)}</p>
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-label={
            open
              ? t("landing.modules.hideDetail", { name })
              : t("landing.modules.showDetail", { name })
          }
          onClick={() => setOpen((v) => !v)}
          className="mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-full border border-border/70 text-muted-foreground transition-all hover:border-primary/50 hover:text-primary"
        >
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </div>

      {open && (
        <div className="mt-4 border-t border-border/50 pt-3">
          <p className="text-sm leading-relaxed text-foreground/90">{t(m.solutionKey)}</p>
          {m.highlightKey ? (
            <p className="mt-3 inline-flex items-center gap-2 rounded-none bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
              {t(m.highlightKey)}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
