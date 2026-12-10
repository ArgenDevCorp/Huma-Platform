/**
 * "Mi cuenta" (B9, decision 9): theme, language and menu order. Personal preferences that
 * stay in this browser; the shell listens to the `huma:settings` event.
 */
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sun, Moon, Globe, GripVertical } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

import { migrateMenuOrder, type MenuItem as SavedMenuItem } from "@/lib/menu-order";

type MenuItem = SavedMenuItem & { enabled: boolean };

/** B22 decision 23: old payroll/records ids become `people` (also here, or saving re-adds them). */
function migrateSavedOrder(order: SavedMenuItem[]): MenuItem[] {
  return migrateMenuOrder(order).map((o) => ({ ...o, enabled: o.enabled !== false }));
}

const DEFAULT_ORDER: MenuItem[] = [
  { id: "overview", label: "Inicio", enabled: true },
  { id: "onboarding", label: "Onboarding", enabled: true },
  { id: "people", label: "Personas", enabled: true },
  { id: "documents", label: "Documentos", enabled: true },
  { id: "offboarding", label: "Offboarding", enabled: true },
  { id: "calendar", label: "Calendarios", enabled: true },
  { id: "absences", label: "Ausencias", enabled: true },
  { id: "analytics", label: "Analytics", enabled: true },
  { id: "surveys", label: "Encuestas", enabled: true },
  { id: "templates", label: "Plantillas", enabled: true },
  { id: "admin", label: "Administración", enabled: true },
  { id: "settings", label: "Ajustes", enabled: true },
];

const MENU_LABEL_KEYS = {
  overview: "settings.menuItems.overview",
  onboarding: "settings.menuItems.onboarding",
  people: "settings.menuItems.people",
  documents: "settings.menuItems.documents",
  offboarding: "settings.menuItems.offboarding",
  calendar: "settings.menuItems.calendar",
  absences: "settings.menuItems.absences",
  analytics: "settings.menuItems.analytics",
  surveys: "settings.menuItems.surveys",
  templates: "settings.menuItems.templates",
  admin: "settings.menuItems.admin",
  settings: "settings.menuItems.settings",
} as const;

const THEME_KEY = "huma-theme";
const ORDER_KEY = "huma-menu-order";

/** Always in the menu: "Ajustes" holds these preferences (an older saved order may hide it). */
const LOCKED_ITEM = "settings";
const isOff = (it: MenuItem) => it.enabled === false && it.id !== LOCKED_ITEM;

function useLocal<T>(key: string, initial: T, migrate?: (v: T) => T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(initial);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        const parsed = JSON.parse(raw) as T;
        setV(migrate ? migrate(parsed) : parsed);
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const set = (nv: T) => {
    setV(nv);
    try {
      localStorage.setItem(key, JSON.stringify(nv));
    } catch {}
    // Broadcast for the shell to react
    window.dispatchEvent(new CustomEvent("huma:settings", { detail: { key, value: nv } }));
  };
  return [v, set];
}

export function AccountSection() {
  const { lang, setLanguage, t } = useT();
  const [theme, setTheme] = useLocal<"light" | "dark">(THEME_KEY, "light");
  const [order, setOrder] = useLocal<MenuItem[]>(ORDER_KEY, DEFAULT_ORDER, (saved) =>
    Array.isArray(saved) ? migrateSavedOrder(saved) : DEFAULT_ORDER,
  );

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") root.classList.add("dark");
    else root.classList.remove("dark");
  }, [theme]);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length) return;
    const next = [...order];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it);
    set_order(next);
  };
  const set_order = (v: MenuItem[]) => setOrder(v);
  const toggleItem = (id: string) => {
    if (id === LOCKED_ITEM) return;
    setOrder(order.map((o) => (o.id === id ? { ...o, enabled: !o.enabled } : o)));
  };

  // Simple drag & drop with HTML5
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  return (
    <div className="space-y-8">
      {/* Appearance */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold uppercase tracking-tight">
          {t("settings.appearance.title")}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 max-w-xl">
          {(
            [
              { key: "light", label: t("settings.appearance.light"), Icon: Sun },
              { key: "dark", label: t("settings.appearance.dark"), Icon: Moon },
            ] as const
          ).map((o) => {
            const active = theme === o.key;
            return (
              <button
                key={o.key}
                type="button"
                onClick={() => setTheme(o.key)}
                className={cn(
                  "flex items-center gap-3 rounded-2xl border p-4 text-left transition-all",
                  active
                    ? "border-primary ring-2 ring-primary/20 bg-primary/5"
                    : "border-border hover:shadow-sm",
                )}
              >
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-muted">
                  <o.Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{o.label}</p>
                  <p className="text-xs text-muted-foreground">
                    {o.key === "dark"
                      ? t("settings.appearance.darkDescription")
                      : t("settings.appearance.lightDescription")}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Language */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold uppercase tracking-tight">
          {t("settings.language.title")}
        </h2>
        <Card className="flex items-center gap-3 p-4 max-w-md">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-muted">
            <Globe className="h-5 w-5" />
          </div>
          <div className="inline-flex rounded-full bg-muted p-1">
            {[
              { k: "es" as const, label: t("settings.language.es") },
              { k: "en" as const, label: t("settings.language.en") },
            ].map((l) => (
              <button
                key={l.k}
                type="button"
                onClick={() => setLanguage(l.k)}
                className={cn(
                  "rounded-full px-4 py-1.5 text-xs font-semibold transition-all",
                  lang === l.k
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground",
                )}
              >
                {l.label}
              </button>
            ))}
          </div>
        </Card>
      </section>

      {/* Customize menu */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold uppercase tracking-tight">{t("settings.menu.title")}</h2>
        <p className="text-xs text-muted-foreground">{t("settings.menu.description")}</p>
        <Card className="p-4 max-w-lg">
          <ul className="space-y-1.5">
            {order.map((it, i) => (
              <li
                key={it.id}
                draggable
                onDragStart={() => setDragIdx(i)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIdx !== null) {
                    move(dragIdx, i);
                    setDragIdx(null);
                  }
                }}
                className={cn(
                  "flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 cursor-grab active:cursor-grabbing",
                  dragIdx === i && "opacity-50",
                )}
              >
                <GripVertical className="h-4 w-4 text-muted-foreground" />
                <span
                  className={cn(
                    "text-sm font-medium flex-1",
                    isOff(it) && "text-muted-foreground line-through",
                  )}
                >
                  {it.id in MENU_LABEL_KEYS
                    ? t(MENU_LABEL_KEYS[it.id as keyof typeof MENU_LABEL_KEYS])
                    : it.label}
                </span>
                <Badge variant="secondary" className="text-[10px]">
                  {i + 1}
                </Badge>
                <button
                  type="button"
                  onClick={() => toggleItem(it.id)}
                  // Ajustes cannot be hidden: it is the way back to these preferences.
                  disabled={it.id === LOCKED_ITEM}
                  title={it.id === LOCKED_ITEM ? t("settings.menu.alwaysVisible") : undefined}
                  aria-label={
                    it.id === LOCKED_ITEM
                      ? t("settings.menu.alwaysVisible")
                      : isOff(it)
                        ? t("settings.menu.enableSection")
                        : t("settings.menu.disableSection")
                  }
                  className={cn(
                    "relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                    isOff(it) ? "bg-muted-foreground/30" : "bg-primary",
                  )}
                >
                  <span
                    className={cn(
                      "absolute top-0.5 h-4 w-4 rounded-full bg-background shadow transition-all",
                      isOff(it) ? "left-0.5" : "left-[1.125rem]",
                    )}
                  />
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex justify-end">
            <Button variant="ghost" size="sm" onClick={() => setOrder(DEFAULT_ORDER)}>
              {t("settings.menu.restoreOrder")}
            </Button>
          </div>
        </Card>
      </section>
    </div>
  );
}
