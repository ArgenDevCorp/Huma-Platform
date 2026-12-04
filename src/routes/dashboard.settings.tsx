import { toast } from "sonner";
import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sun, Moon, Globe, GripVertical, Upload, Trash2, ImageIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/dashboard/settings")({
  head: () => humaHead("Ajustes", "Idioma, logos y preferencias de tu espacio de trabajo en HUMA."),
  component: Settings,
});

type MenuItem = { id: string; label: string; enabled: boolean };

const DEFAULT_ORDER: MenuItem[] = [
  { id: "overview", label: "Inicio", enabled: true },
  { id: "onboarding", label: "Onboarding", enabled: true },
  { id: "payroll", label: "Nómina", enabled: true },
  { id: "records", label: "Legajos", enabled: true },
  { id: "documents", label: "Documentos", enabled: true },
  { id: "offboarding", label: "Offboarding", enabled: true },
  { id: "calendar", label: "Calendarios", enabled: true },
  { id: "analytics", label: "Analytics", enabled: true },
  { id: "surveys", label: "Encuestas", enabled: true },
  { id: "templates", label: "Plantillas", enabled: true },
  { id: "admin", label: "Administración", enabled: true },
  { id: "settings", label: "Ajustes", enabled: true },
];

const THEME_KEY = "huma-theme";
const ORDER_KEY = "huma-menu-order";
const WORKSPACE_LOGO_KEY = "huma-workspace-logo";
const INSTITUTIONAL_LOGO_KEY = "huma-institutional-logo";
const COMPANY_NAME_KEY = "huma-company-name";

function useLocal<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(initial);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) setV(JSON.parse(raw) as T);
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

function LogoUploader({
  label,
  description,
  storageKey,
  aspect = "square",
}: {
  label: string;
  description: string;
  storageKey: string;
  aspect?: "square" | "wide";
}) {
  const [dataUrl, setDataUrl] = useLocal<string | null>(storageKey, null);
  const onFile = (f: File) => {
    if (f.size > 1024 * 1024) {
      toast.error("El logo supera 1 MB. Elegí una imagen más liviana.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setDataUrl(reader.result as string);
    reader.readAsDataURL(f);
  };
  return (
    <Card className="p-5 space-y-3">
      <div>
        <h3 className="text-base font-semibold">{label}</h3>
        <p className="mt-1 text-xs text-muted-foreground">{description}</p>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <div
          className={cn(
            "grid shrink-0 place-items-center rounded-xl border border-dashed border-border bg-muted/40 overflow-hidden",
            aspect === "square" ? "h-20 w-20" : "h-20 w-52",
          )}
        >
          {dataUrl ? (
            <img src={dataUrl} alt={label} className="max-h-full max-w-full object-contain" />
          ) : (
            <ImageIcon className="h-6 w-6 text-muted-foreground" />
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <label>
            <input
              type="file"
              accept="image/png,image/jpeg"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onFile(f);
              }}
            />
            <Button asChild variant="outline" className="gap-1.5 cursor-pointer">
              <span>
                <Upload className="h-4 w-4" /> Subir logo
              </span>
            </Button>
          </label>
          {dataUrl && (
            <Button
              variant="ghost"
              className="gap-1.5 text-destructive"
              onClick={() => setDataUrl(null)}
            >
              <Trash2 className="h-4 w-4" /> Eliminar logo
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}

function Settings() {
  const { lang, setLanguage, t } = useT();
  const [theme, setTheme] = useLocal<"light" | "dark">(THEME_KEY, "light");
  const [order, setOrder] = useLocal<MenuItem[]>(ORDER_KEY, DEFAULT_ORDER);
  const [companyName, setCompanyName] = useLocal<string>(COMPANY_NAME_KEY, "HUMA");

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") root.classList.add("dark");
    else root.classList.remove("dark");
  }, [theme]);

  const T = useCallback((es: string, en: string) => t(es, en), [t]);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length) return;
    const next = [...order];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it);
    set_order(next);
  };
  const set_order = (v: MenuItem[]) => setOrder(v);
  const toggleItem = (id: string) =>
    setOrder(order.map((o) => (o.id === id ? { ...o, enabled: !o.enabled } : o)));

  // Simple drag & drop with HTML5
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  return (
    <div className="space-y-8">
      <h1 className="text-4xl font-black uppercase tracking-tight">{T("AJUSTES", "SETTINGS")}</h1>

      {/* Apariencia */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold uppercase tracking-tight">
          {T("Apariencia", "Appearance")}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 max-w-xl">
          {(
            [
              { key: "light", label: T("Modo claro", "Light mode"), Icon: Sun },
              { key: "dark", label: T("Modo oscuro", "Dark mode"), Icon: Moon },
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
                      ? T("Violetas oscuros y grises cálidos.", "Deep violets and warm grays.")
                      : T("Fondos claros y colores HUMA.", "Light backgrounds and HUMA colors.")}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Idioma */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold uppercase tracking-tight">{T("Idioma", "Language")}</h2>
        <Card className="flex items-center gap-3 p-4 max-w-md">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-muted">
            <Globe className="h-5 w-5" />
          </div>
          <div className="inline-flex rounded-full bg-muted p-1">
            {[
              { k: "es" as const, label: "Español" },
              { k: "en" as const, label: "English" },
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

      {/* Personalizar menú */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold uppercase tracking-tight">
          {T("Personalizar menú", "Customize menu")}
        </h2>
        <p className="text-xs text-muted-foreground">
          {T(
            "Arrastrá los ítems para reordenar el menú lateral y usá el interruptor para mostrar u ocultar cada sección.",
            "Drag items to reorder the sidebar and use the switch to show or hide each section.",
          )}
        </p>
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
                    it.enabled === false && "text-muted-foreground line-through",
                  )}
                >
                  {DEFAULT_ORDER.find((d) => d.id === it.id)?.label ?? it.label}
                </span>
                <Badge variant="secondary" className="text-[10px]">
                  {i + 1}
                </Badge>
                <button
                  type="button"
                  onClick={() => toggleItem(it.id)}
                  aria-label={it.enabled === false ? "Activar sección" : "Desactivar sección"}
                  className={cn(
                    "relative h-5 w-9 shrink-0 rounded-full transition-colors",
                    it.enabled === false ? "bg-muted-foreground/30" : "bg-primary",
                  )}
                >
                  <span
                    className={cn(
                      "absolute top-0.5 h-4 w-4 rounded-full bg-background shadow transition-all",
                      it.enabled === false ? "left-0.5" : "left-[1.125rem]",
                    )}
                  />
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex justify-end">
            <Button variant="ghost" size="sm" onClick={() => setOrder(DEFAULT_ORDER)}>
              {T("Restaurar orden", "Restore default")}
            </Button>
          </div>
        </Card>
      </section>

      {/* Nombre de empresa */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold uppercase tracking-tight">
          {T("Nombre de la empresa", "Company name")}
        </h2>
        <Card className="p-4 max-w-md">
          <input
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="Ej: HUMA"
          />
          <p className="mt-2 text-xs text-muted-foreground">
            {T(
              "Se usa como iniciales si no cargás un logo del workspace.",
              "Used as initials when no workspace logo is uploaded.",
            )}
          </p>
        </Card>
      </section>

      {/* Logos */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold uppercase tracking-tight">{T("Logos", "Logos")}</h2>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
          <LogoUploader
            label={T("Logo del espacio de trabajo", "Workspace logo")}
            description={T(
              "Este logo se mostrará en la esquina superior izquierda de tu espacio de trabajo en HUMA. Si no agregás uno, mostraremos automáticamente las iniciales de tu empresa. Subí una imagen PNG (preferentemente con fondo transparente), de aproximadamente 80 × 80 px y un tamaño máximo de 1 MB.",
              "This logo will appear in the top-left corner of your HUMA workspace. If you don't upload one, we'll show your company initials automatically. Upload a PNG (preferably with transparent background), around 80 × 80 px and up to 1 MB.",
            )}
            storageKey={WORKSPACE_LOGO_KEY}
            aspect="square"
          />
          <LogoUploader
            label={T("Logo institucional de la empresa", "Institutional logo")}
            description={T(
              "Este logo será utilizado en documentos oficiales y exportaciones generadas desde HUMA, como reportes, resúmenes inteligentes y archivos PDF. Recomendamos subir una imagen PNG con fondo transparente de aproximadamente 260 × 80 px y un tamaño máximo de 1 MB.",
              "Used in official documents and exports generated from HUMA (reports, intelligent summaries, PDFs). We recommend a transparent PNG around 260 × 80 px and up to 1 MB.",
            )}
            storageKey={INSTITUTIONAL_LOGO_KEY}
            aspect="wide"
          />
        </div>
      </section>
    </div>
  );
}
