import { createFileRoute, Link } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { Card } from "@/components/ui/card";
import {
  Cake,
  PartyPopper,
  Building2,
  UserPlus,
  LogOut,
  ChevronRight,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { usePeopleStore } from "@/lib/people-store";
import { payrollModel } from "@/lib/payroll-model";
import { readCustomEvents } from "@/lib/calendar-store";
import { greetingName, readCurrentUser } from "@/lib/current-user";
import {
  UPCOMING_WEEKS,
  dayLabel,
  weekLabel,
  weeklyNews,
  type NewsCategory,
  type NewsItem,
} from "@/lib/weekly-news";
import { HandCircle, HandUnderline } from "@/components/brand";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/dashboard/")({
  head: () =>
    humaHead(
      "Inicio",
      "Las novedades de la semana de tu equipo: próximos ingresos, bajas, cumpleaños, aniversarios y eventos.",
    ),
  component: Home,
});

// Izquierda: lo que hay que gestionar (ingresos y bajas). Derecha: celebraciones y eventos.
const CATEGORIES: {
  id: NewsCategory;
  title: string;
  hint: string;
  empty: string;
  icon: LucideIcon;
  tint: string;
  tile: string;
  mark: "circle" | "underline";
  column: 0 | 1;
  all: { label: string; to: string };
}[] = [
  {
    id: "ingresos",
    title: "Próximos ingresos",
    hint: `por arrancar su onboarding · próximas ${UPCOMING_WEEKS + 1} semanas`,
    empty: "No hay ingresos en camino.",
    icon: UserPlus,
    tint: "bg-lima text-ciruela",
    tile: "bg-lima text-ciruela",
    mark: "circle",
    column: 0,
    all: { label: "Ver onboarding", to: "/dashboard/onboarding" },
  },
  {
    id: "bajas",
    title: "Bajas",
    hint: "planificadas para esta semana",
    empty: "No hay bajas planificadas esta semana.",
    icon: LogOut,
    tint: "bg-rosa text-ciruela",
    tile: "bg-rosa text-ciruela",
    mark: "circle",
    column: 0,
    all: { label: "Ver offboarding", to: "/dashboard/offboarding" },
  },
  {
    id: "cumpleanos",
    title: "Cumpleaños",
    hint: "esta semana",
    empty: "Nadie cumple años esta semana.",
    icon: Cake,
    tint: "bg-celeste text-ciruela",
    tile: "bg-celeste text-ciruela",
    mark: "underline",
    column: 1,
    all: { label: "Ver calendario", to: "/dashboard/calendar" },
  },
  {
    id: "aniversarios",
    title: "Aniversarios",
    hint: "esta semana",
    empty: "No hay aniversarios esta semana.",
    icon: PartyPopper,
    tint: "bg-rosa text-ciruela",
    tile: "border border-border bg-card text-ciruela dark:text-crema",
    mark: "underline",
    column: 1,
    all: { label: "Ver calendario", to: "/dashboard/calendar" },
  },
  {
    id: "eventos",
    title: "Eventos",
    hint: "esta semana",
    empty: "No hay eventos de la empresa esta semana.",
    icon: Building2,
    tint: "bg-ciruela text-lima",
    tile: "bg-ciruela text-lima",
    mark: "circle",
    column: 1,
    all: { label: "Ver calendario", to: "/dashboard/calendar" },
  },
];
/** Filas visibles por bloque antes de "Ver más". */
const MAX_ROWS = 8;
const KIND_ICON: Record<string, LucideIcon> = { birthday: Cake, anniversary: PartyPopper };

function NewsRow({ item, today }: { item: NewsItem; today: string }) {
  const cat = CATEGORIES.find((c) => c.id === item.category)!;
  const Icon = KIND_ICON[item.kind] ?? cat.icon;
  const past = item.date < today;
  const when = dayLabel(item.date, today);
  return (
    <li>
      <Link
        to={item.link.to}
        search={item.link.search as never}
        className={cn(
          "group flex items-center gap-3 rounded-md border border-border bg-card p-3 transition-all hover:-translate-y-0.5 hover:border-ciruela/30 hover:shadow-sm",
          past && "opacity-70",
        )}
      >
        <span className={cn("grid h-10 w-10 shrink-0 place-items-center", cat.tint)}>
          <Icon className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{item.title}</span>
          <span className="block truncate text-xs text-muted-foreground">{item.detail}</span>
        </span>
        <span
          className={cn(
            "shrink-0 rounded-sm px-2.5 py-0.5 text-[11px] font-semibold",
            when === "Hoy" ? "bg-lima text-ciruela" : "bg-muted text-muted-foreground",
          )}
        >
          {when}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
      </Link>
    </li>
  );
}

function Home() {
  // Mismos datos que Nómina, Onboarding y Calendarios.
  const store = usePeopleStore();
  const today = new Date().toLocaleDateString("sv-SE");
  const model = useMemo(() => payrollModel(store, today), [store, today]);
  const onboardingIds = useMemo(
    () =>
      new Set(
        model.all
          .filter(
            (p) =>
              (store.overrides[p.id] ?? store.overrides[p.name]) === "en_onboarding" ||
              p.lifecycle === "Próximo ingreso",
          )
          .map((p) => p.id),
      ),
    [model, store.overrides],
  );
  // Nombre y eventos propios viven en el navegador: se leen al montar.
  const [name, setName] = useState("");
  const [news, setNews] = useState<NewsItem[] | null>(null);
  useEffect(() => {
    setName(greetingName(readCurrentUser()));
  }, []);
  useEffect(() => {
    setNews(weeklyNews(model.all, readCustomEvents(), onboardingIds, today));
  }, [model, onboardingIds, today]);

  const [expanded, setExpanded] = useState<Set<NewsCategory>>(new Set());
  const byCat = (id: NewsCategory) => (news ?? []).filter((n) => n.category === id);
  const total = news?.length ?? 0;
  const todayCount = (news ?? []).filter((n) => n.date === today).length;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-5xl sm:text-6xl">
          Hola,{" "}
          <span className="relative inline-block">
            {name || " "}
            <HandUnderline className="absolute -bottom-3 left-0 h-4 w-full text-rosa" />
          </span>
        </h1>
        <p className="mt-6 text-lg">Te contamos las novedades de la semana.</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {weekLabel(today)}
          {news &&
            ` · ${total} ${total === 1 ? "novedad" : "novedades"}${todayCount ? ` · ${todayCount} para hoy` : ""}`}
        </p>
      </div>

      {/* Resumen en números, en bloques de color con el número marcado a mano (manual, pág. 36). */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {CATEGORIES.map((c) => {
          const n = byCat(c.id).length;
          return (
            <a
              key={c.id}
              href={`#${c.id}`}
              onClick={(e) => {
                e.preventDefault();
                document
                  .getElementById(c.id)
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              className={cn(
                "group flex flex-col justify-between gap-3 p-4 transition-transform hover:-translate-y-0.5",
                c.tile,
              )}
            >
              <span className="text-sm font-medium">{c.title}</span>
              <span className="relative ml-2 inline-block self-start px-1.5">
                <b className="font-display text-4xl font-extrabold tabular-nums">
                  {news ? n : "–"}
                </b>
                {c.mark === "circle" ? (
                  <HandCircle
                    className={cn(
                      "absolute -inset-x-3 -inset-y-1 h-[calc(100%+0.5rem)] w-[calc(100%+1.5rem)]",
                      c.id === "ingresos" || c.id === "eventos" ? "text-rosa" : "text-celeste",
                    )}
                    width={2}
                  />
                ) : (
                  <HandUnderline
                    className={cn(
                      "absolute -bottom-1 left-0 h-2.5 w-[140%]",
                      c.id === "cumpleanos" ? "text-white" : "text-rosa",
                    )}
                    width={2}
                  />
                )}
              </span>
            </a>
          );
        })}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {[CATEGORIES.filter((c) => c.column === 0), CATEGORIES.filter((c) => c.column === 1)].map(
          (column, ci) => (
            <div key={ci} className="space-y-4">
              {column.map((c) => {
                const items = byCat(c.id);
                const open = expanded.has(c.id);
                const visible = open ? items : items.slice(0, MAX_ROWS);
                return (
                  <Card key={c.id} id={c.id} className="scroll-mt-24 p-5">
                    <div className="mb-4 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span className={cn("grid h-10 w-10 place-items-center", c.tint)}>
                          <c.icon className="h-5 w-5" />
                        </span>
                        <div>
                          <h2 className="text-lg">{c.title}</h2>
                          <p className="text-xs text-muted-foreground">
                            {items.length} {c.hint}
                          </p>
                        </div>
                      </div>
                      <Link
                        to={c.all.to as never}
                        className="text-xs font-semibold text-primary hover:underline"
                      >
                        {c.all.label} →
                      </Link>
                    </div>
                    {news === null ? (
                      <div className="h-16 animate-pulse rounded-2xl bg-muted/60" />
                    ) : items.length ? (
                      <>
                        <ul className="space-y-2">
                          {visible.map((it) => (
                            <NewsRow key={it.id} item={it} today={today} />
                          ))}
                        </ul>
                        {items.length > MAX_ROWS && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpanded((s) => {
                                const n = new Set(s);
                                if (n.has(c.id)) n.delete(c.id);
                                else n.add(c.id);
                                return n;
                              })
                            }
                            className="mt-3 w-full rounded-md border border-border py-2 text-xs font-semibold text-muted-foreground transition-colors hover:border-ciruela/40 hover:text-foreground"
                          >
                            {open ? "Ver menos" : `Ver ${items.length - MAX_ROWS} más`}
                          </button>
                        )}
                      </>
                    ) : (
                      <p className="rounded-2xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
                        {c.empty}
                      </p>
                    )}
                  </Card>
                );
              })}
            </div>
          ),
        )}
      </div>
    </div>
  );
}
