import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { PageTitle } from "@/components/page-title";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import {
  Users, UserMinus, Activity, UserPlus, History, ClipboardList,
  ArrowUpRight, ArrowDownRight, Cake, PartyPopper, LogOut, Building2,
  CalendarDays, BarChart3, MessageSquareHeart, FolderOpen, Settings, FileText,
} from "lucide-react";
import { summaryKpis, employees, exits, newHiresInProgress } from "@/lib/sample-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/dashboard/")({ head: () => humaHead("Resumen", "Indicadores clave de RRHH: ingresos, bajas, rotación y clima laboral de tu empresa."), component: Overview });

const VIOLET = "#3A1747";
const TURQ = "#3A1747";
const CORAL = "#3A1747";

type KpiToneKey = "violet" | "turq" | "coral" | "yellow";
type Delta = { text: string; positive: boolean; vs: string };
type KpiCardProps = {
  icon: any;
  label: string;
  value: React.ReactNode;
  delta?: Delta;
  tone?: KpiToneKey;
};

function KpiCard({ icon: Icon, label, value, delta, tone = "violet" }: KpiCardProps) {
  const toneStyles: Record<KpiToneKey, { bg: string; color: string }> = {
    violet: { bg: "#CBB7FF", color: VIOLET },
    turq:   { bg: "#A9C9EE", color: TURQ },
    coral:  { bg: "#FF9EC7", color: CORAL },
    yellow: { bg: "#D7F54A", color: "#3A1747" },
  };
  const t = toneStyles[tone];
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="grid h-11 w-11 place-items-center rounded-xl" style={{ background: t.bg, color: t.color }}>
          <Icon className="h-5 w-5" />
        </div>
        {delta && (
          <span className={cn(
            "inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold",
            delta.positive ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700",
          )}>
            {delta.positive ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
            {delta.text}
          </span>
        )}
      </div>
      <p className="mt-4 text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-black tracking-tight">{value}</p>
      {delta && <p className="mt-1 text-[11px] text-muted-foreground">{delta.vs}</p>}
    </Card>
  );
}

type ResumenEvent = {
  id: string;
  icon: any;
  color: string;
  bg: string;
  title: string;
  detail: string;
  when: string;
};

const eventsNext7Days: ResumenEvent[] = [
  { id: "e1", icon: Cake,       color: "#3A1747", bg: "#D7F54A", title: "Cumple de Ana Martínez", detail: "Diseño",     when: "Hoy" },
  { id: "e2", icon: UserPlus,   color: TURQ,      bg: "#A9C9EE", title: "Ingreso · Martina López", detail: "Diseño",    when: "En 2 días" },
  { id: "e3", icon: PartyPopper,color: VIOLET,    bg: "#CBB7FF", title: "Aniversario · Camila Torres", detail: "3 años · Personas", when: "En 3 días" },
  { id: "e4", icon: LogOut,     color: CORAL,     bg: "#FF9EC7", title: "Último día · Gustavo Índigo", detail: "Comercial", when: "En 5 días" },
  { id: "e5", icon: Building2,  color: "#3A1747", bg: "#CBB7FF", title: "All-Hands trimestral", detail: "Toda la empresa", when: "En 7 días" },
];

function Overview() {
  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <PageTitle>RESUMEN</PageTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            Período: Año completo (Enero – Fecha actual)
          </p>
        </div>
        <Badge variant="secondary" className="rounded-full">Última actualización: hace 2 min</Badge>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          icon={Users}
          label="Ingresos"
          value={summaryKpis.hires.value}
          delta={{ text: summaryKpis.hires.delta, positive: summaryKpis.hires.positive, vs: summaryKpis.hires.vs }}
        />
        <KpiCard
          icon={UserMinus}
          label="Bajas"
          value={summaryKpis.exits.value}
          delta={{ text: summaryKpis.exits.delta, positive: summaryKpis.exits.positive, vs: summaryKpis.exits.vs }}
          tone="coral"
        />
        <KpiCard
          icon={Activity}
          label="Tasa de rotación"
          value={summaryKpis.turnover.value}
          delta={{ text: summaryKpis.turnover.delta, positive: summaryKpis.turnover.positive, vs: summaryKpis.turnover.vs }}
          tone="turq"
        />
        <KpiCard
          icon={ClipboardList}
          label="Personas en onboarding"
          value={newHiresInProgress.length}
          tone="yellow"
        />
        <KpiCard
          icon={UserPlus}
          label="Nómina actual"
          value={employees.length + 276}
        />
        <KpiCard
          icon={History}
          label="Empleados históricos"
          value={employees.length + exits.length + 309}
          tone="turq"
        />
      </div>

      {/* Separator */}
      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-border" />
        <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Resumen por módulos</span>
        <div className="h-px flex-1 bg-border" />
      </div>

      {/* Module summary — Calendar */}
      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl" style={{ background: "#CBB7FF", color: VIOLET }}>
              <CalendarDays className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-semibold">Calendario</h3>
              <p className="text-xs text-muted-foreground">Próximos eventos · siguientes 7 días</p>
            </div>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link to="/dashboard/calendar">Ver calendario</Link>
          </Button>
        </div>

        <ul className="mt-5 grid gap-2.5 md:grid-cols-2">
          {eventsNext7Days.map((e) => (
            <li key={e.id} className="flex items-center gap-3 rounded-xl border border-border bg-card p-3 transition-shadow hover:shadow-sm">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg" style={{ background: e.bg, color: e.color }}>
                <e.icon className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{e.title}</p>
                <p className="truncate text-xs text-muted-foreground">{e.detail}</p>
              </div>
              <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{e.when}</span>
            </li>
          ))}
        </ul>
      </Card>

      {/* Quick access to modules */}
      <div>
        <div className="mb-4 flex items-center gap-3">
          <div className="h-px flex-1 bg-border" />
          <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Accesos rápidos</span>
          <div className="h-px flex-1 bg-border" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {[
            { emoji: "🚀", title: "Onboarding",       desc: "Gestioná incorporaciones, checklists y tareas por fase.",     to: "/dashboard/onboarding",  cta: "Abrir Onboarding",     Icon: ClipboardList, tone: "#CBB7FF", color: VIOLET },
            { emoji: "👥", title: "Nómina",           desc: "Consultá colaboradores activos, bajas e historial.",           to: "/dashboard/payroll",     cta: "Abrir Nómina",         Icon: Users,        tone: "#A9C9EE", color: TURQ   },
            { emoji: "📁", title: "Legajos",          desc: "Accedé a la documentación personal de cada colaborador.",       to: "/dashboard/records",     cta: "Abrir Legajos",        Icon: FolderOpen,   tone: "#D7F54A", color: "#3A1747" },
            { emoji: "👋", title: "Offboarding",      desc: "Gestioná bajas, tareas pendientes y seguimiento de egresos.",   to: "/dashboard/offboarding", cta: "Abrir Offboarding",    Icon: UserMinus,    tone: "#FF9EC7", color: CORAL  },
            { emoji: "📅", title: "Calendarios",      desc: "Cumpleaños, ingresos, egresos y eventos de la empresa.",        to: "/dashboard/calendar",    cta: "Abrir Calendarios",    Icon: CalendarDays, tone: "#CBB7FF", color: "#3A1747" },
            { emoji: "📊", title: "Analytics Highlights", desc: "Visualizá los principales indicadores y métricas de tu organización.", to: "/dashboard/analytics", cta: "Abrir Analytics",  Icon: BarChart3,    tone: "#CBB7FF", color: VIOLET },
            { emoji: "💬", title: "Encuestas de clima",   desc: "Consultá resultados, respuestas y evolución del clima laboral.",       to: "/dashboard/surveys",   cta: "Abrir Encuestas",  Icon: MessageSquareHeart, tone: "#A9C9EE", color: TURQ },
            { emoji: "📄", title: "Plantillas",           desc: "Correos y comunicaciones listos para usar con variables dinámicas.",   to: "/dashboard/templates", cta: "Abrir Plantillas", Icon: FileText,     tone: "#CBB7FF", color: "#3A1747" },
            { emoji: "⚙️", title: "Ajustes",              desc: "Personalizá menú, logos, idioma y modo claro/oscuro del workspace.",    to: "/dashboard/settings",  cta: "Abrir Ajustes",    Icon: Settings,     tone: "#D7F54A", color: "#3A1747" },
            { emoji: "⚙️", title: "Administración",   desc: "Configurá usuarios, roles, permisos e integraciones.",          to: "/dashboard/admin",       cta: "Abrir Administración", Icon: Settings,     tone: "#FF9EC7", color: CORAL  },
          ].map((m) => (
            <Card key={m.title} className="group flex flex-col p-5 transition-all hover:-translate-y-0.5 hover:shadow-md">
              <div className="flex items-start justify-between gap-3">
                <div className="grid h-11 w-11 place-items-center rounded-xl text-lg" style={{ background: m.tone, color: m.color }}>
                  <m.Icon className="h-5 w-5" />
                </div>
                <span className="text-2xl leading-none">{m.emoji}</span>
              </div>
              <p className="mt-4 text-base font-semibold tracking-tight">{m.title}</p>
              <p className="mt-1 flex-1 text-sm text-muted-foreground">{m.desc}</p>
              <Button size="sm" className="mt-4 w-full" asChild>
                <Link to={m.to as any}>{m.cta} →</Link>
              </Button>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
