import { useState } from "react";
import { CARD } from "@/components/landing/section-header";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import {
  BarChart3,
  Briefcase,
  CalendarDays,
  ChevronDown,
  ClipboardCheck,
  FileSignature,
  LogOut,
  Mail,
  MessageSquareText,
  Palmtree,
  Receipt,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";

export type ModuleItem = {
  /** Stable identifier (also the React key and the i18n key under `landing.modules`). */
  id: ModuleId;
  /** Short subtitle below the name. */
  subtitleKey?: string;
  /** Uses `solutionAuto`/`highlightAuto` instead of `solution`/`highlight` (surveys, B5 T7). */
  auto?: boolean;
  /** Has a `highlight` badge in the detail. */
  highlight?: boolean;
  icon: LucideIcon;
};

type ModuleId =
  | "recruiting"
  | "onboarding"
  | "people"
  | "documents"
  | "payslips"
  | "absences"
  | "offboarding"
  | "calendars"
  | "surveys"
  | "analytics"
  | "templates"
  | "portal";

const ICONS: Record<ModuleId, LucideIcon> = {
  recruiting: Briefcase,
  onboarding: ClipboardCheck,
  people: Users,
  documents: FileSignature,
  payslips: Receipt,
  absences: Palmtree,
  offboarding: LogOut,
  calendars: CalendarDays,
  surveys: MessageSquareText,
  analytics: BarChart3,
  templates: Mail,
  portal: UserRound,
};

/** The product's current screens, in the order a person goes through them (hire → exit). */
const ORDER: Omit<ModuleItem, "icon">[] = [
  { id: "recruiting", highlight: true },
  { id: "onboarding" },
  { id: "people" },
  { id: "documents" },
  { id: "payslips" },
  { id: "absences" },
  { id: "portal", highlight: true },
  { id: "offboarding" },
  { id: "calendars" },
  { id: "surveys", auto: true, highlight: true },
  { id: "analytics" },
  { id: "templates" },
];

export const MODULES: ModuleItem[] = ORDER.map((m) => ({
  ...m,
  icon: ICONS[m.id],
}));

const key = (m: ModuleItem, field: "name" | "question" | "solution" | "highlight") =>
  `landing.modules.${m.id}.${field}${m.auto && (field === "solution" || field === "highlight") ? "Auto" : ""}`;

export function ModuleCard({ m }: { m: ModuleItem }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const name = t(key(m, "name"));
  return (
    <div
      className={cn(
        "group relative flex flex-col overflow-hidden p-4 transition-colors hover:border-ciruela/40",
        CARD,
      )}
    >
      {/* Icon and name on one row (12 cards still fit one desktop screen, 4 per row). */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center bg-rosa text-ciruela">
            <m.icon className="h-5 w-5" />
          </span>
          <h3 className="text-lg leading-tight text-foreground">{name}</h3>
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
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-border/70 text-muted-foreground transition-all hover:border-primary/50 hover:text-primary"
        >
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </div>
      {m.subtitleKey && (
        <p className="mt-2 text-xs font-semibold uppercase tracking-[0.12em] text-ciruela/70">
          {t(m.subtitleKey)}
        </p>
      )}
      <p className="mt-2 text-sm leading-snug text-muted-foreground">{t(key(m, "question"))}</p>

      {open && (
        <div className="mt-4 border-t border-border/50 pt-3">
          <p className="text-sm leading-relaxed text-foreground/90">{t(key(m, "solution"))}</p>
          {m.highlight ? (
            <p className="mt-3 inline-flex items-center gap-2 rounded-none bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
              {t(key(m, "highlight"))}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
