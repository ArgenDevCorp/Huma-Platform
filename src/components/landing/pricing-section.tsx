import { useEffect, useMemo, useState } from "react";
import * as SliderPrimitive from "@radix-ui/react-slider";
import { Check, ChevronDown, Minus, Sparkles, Users } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { HandCircle, HandUnderline } from "@/components/brand";
import { selectPlanAndScroll } from "@/components/landing/contact-section";
import { COUNTRIES, formatLocal, getExchangeRates, type FxRates } from "@/lib/fx";
import {
  ANNUAL_MONTHS, COMPARISON, MAX_SEATS, PRICING_PLANS, SETUP_FEE, annualTotal, monthlyTotal, usd,
} from "@/lib/pricing";
import { cn } from "@/lib/utils";

/** Slider con un control grande para usarlo cómodo con el dedo. */
function SeatsSlider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <SliderPrimitive.Root
      value={[value]}
      min={1}
      max={MAX_SEATS}
      step={1}
      onValueChange={([v]) => onChange(v)}
      aria-label="Cantidad de colaboradores"
      className="relative flex h-8 w-full touch-none select-none items-center"
    >
      <SliderPrimitive.Track className="relative h-2.5 w-full grow overflow-hidden rounded-full bg-ciruela/15">
        <SliderPrimitive.Range className="absolute h-full rounded-full bg-ciruela" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb className="block h-7 w-7 rounded-full border-[3px] border-ciruela bg-lima shadow-md transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-celeste" />
    </SliderPrimitive.Root>
  );
}

export function PricingSection() {
  const [billing, setBilling] = useState<"mensual" | "anual">("mensual");
  const [seats, setSeats] = useState(50);
  const [showTable, setShowTable] = useState(false);
  const [rates, setRates] = useState<FxRates | null>(null);
  const [countryCode, setCountryCode] = useState("");
  useEffect(() => {
    let alive = true;
    getExchangeRates().then((r) => alive && setRates(r));
    return () => { alive = false; };
  }, []);
  const country = useMemo(() => COUNTRIES.find((c) => c.code === countryCode) ?? null, [countryCode]);
  const rate = country && rates ? rates.rates[country.currency] : null;
  const annual = billing === "anual";
  const setSeatsSafe = (v: number) => setSeats(Math.min(MAX_SEATS, Math.max(1, Math.round(v) || 1)));

  return (
    <section id="precios" className="relative scroll-mt-[84px] overflow-hidden bg-white py-20 dark:bg-[#2D1338] lg:py-24">
      <div className="relative z-10 mx-auto w-full max-w-6xl px-4 sm:px-6">
        {/* Clientes Fundadores */}
        <div className="relative mb-12 flex flex-col items-start gap-4 rounded-md bg-rosa p-5 text-ciruela sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 shrink-0 bg-ciruela px-2 py-1 font-display text-sm font-extrabold text-lima">5</span>
            <div>
              <p className="font-display text-lg font-extrabold leading-snug sm:text-xl">
                Buscamos{" "}
                <span className="relative inline-block">
                  5 empresas
                  <HandCircle className="absolute -inset-x-[10%] -inset-y-[30%] h-[160%] w-[120%] text-ciruela" width={2} />
                </span>{" "}
                para construir HUMA juntas.
              </p>
              <p className="mt-1 text-sm text-ciruela/85">
                Vos nos contás qué funciona y qué falta. Nosotras te damos 30% de descuento durante un año. Un trato justo.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => selectPlanAndScroll("Clientes Fundadores")}
            className="shrink-0 rounded-none bg-ciruela px-5 py-3 text-sm font-semibold text-crema transition-opacity hover:opacity-90"
          >
            Quiero uno de los 5 lugares
          </button>
        </div>

        {/* Título */}
        <div className="mx-auto max-w-4xl text-center">
          <span className="inline-block rounded-none bg-lima px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-ciruela">
            Precios de lanzamiento
          </span>
          <h2 className="mt-5 text-4xl leading-[1.05] sm:text-5xl">
            Precios simples, que{" "}
            <span className="relative inline-block">
              crecen
              <HandUnderline className="absolute -bottom-2 left-0 h-3 w-full text-rosa" />
            </span>{" "}
            con tu equipo
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-lg text-muted-foreground">
            <span className="font-semibold text-ciruela">Precios claros. Como tiene que ser.</span> Pagás según cuántas personas tiene tu equipo.{" "}
            <span className="relative inline-block whitespace-nowrap text-ciruela">
              Sin letra chica.
              <HandUnderline className="absolute -bottom-1.5 left-0 h-2.5 w-full text-rosa" width={2.5} />
            </span>
          </p>
        </div>

        {/* Mensual / anual, calculadora y moneda */}
        <div className="mx-auto mt-10 grid max-w-4xl gap-6 rounded-3xl border border-border bg-crema/60 p-5 dark:bg-card sm:p-6 lg:grid-cols-[auto_1fr_auto] lg:items-center lg:gap-8">
          <div className="flex flex-col items-start gap-2">
            <div role="radiogroup" aria-label="Forma de pago" className="inline-flex rounded-none border border-border bg-card p-1">
              {(["mensual", "anual"] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  role="radio"
                  aria-checked={billing === b}
                  onClick={() => setBilling(b)}
                  className={cn("rounded-none px-5 py-2 text-sm font-semibold capitalize transition-colors", billing === b ? "bg-ciruela text-crema" : "text-muted-foreground hover:text-foreground")}
                >
                  {b === "mensual" ? "Mensual" : "Anual"}
                </button>
              ))}
            </div>
            <span className={cn("rounded-none bg-lima px-2.5 py-0.5 text-xs font-semibold text-ciruela transition-opacity", annual ? "opacity-100" : "opacity-0")} aria-hidden={!annual}>
              2 meses gratis
            </span>
          </div>

          <div>
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="seats" className="text-sm font-semibold">Cantidad de colaboradores</label>
              <Input
                id="seats"
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_SEATS}
                value={seats}
                onChange={(e) => setSeatsSafe(Number(e.target.value))}
                className="h-9 w-24 rounded-none text-center font-semibold"
              />
            </div>
            <div className="mt-3"><SeatsSlider value={seats} onChange={setSeatsSafe} /></div>
            <div className="mt-1 flex justify-between text-[11px] text-muted-foreground"><span>1</span><span>{MAX_SEATS}</span></div>
          </div>

          <div className="flex flex-col items-start gap-2 lg:items-end">
            <p className="text-xs font-semibold uppercase tracking-[0.15em] text-muted-foreground">🌎 Elegí tu moneda</p>
            <Select value={countryCode} onValueChange={setCountryCode}>
              <SelectTrigger className="w-56 rounded-none bg-card"><SelectValue placeholder="Seleccioná tu país" /></SelectTrigger>
              <SelectContent>
                {COUNTRIES.map((c) => <SelectItem key={c.code} value={c.code}>{c.flag} {c.name} ({c.currency})</SelectItem>)}
              </SelectContent>
            </Select>
            {country && rate ? (
              <p className="text-xs text-muted-foreground">1 USD = {rate.toLocaleString("es-AR", { maximumFractionDigits: 2 })} {country.currency}</p>
            ) : null}
          </div>
        </div>

        {seats >= MAX_SEATS && (
          <p className="mx-auto mt-4 max-w-4xl rounded-2xl bg-celeste/40 px-4 py-3 text-center text-sm font-medium">
            ¿Más de 200 colaboradores?{" "}
            <button type="button" onClick={() => selectPlanAndScroll("Empresas (+200)")} className="font-semibold underline underline-offset-2">
              Hablemos de un plan Empresas.
            </button>
          </p>
        )}

        {/* Planes */}
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {PRICING_PLANS.map((p) => {
            const total = annual ? annualTotal(p, seats) : monthlyTotal(p, seats);
            return (
              <article
                key={p.id}
                className={cn(
                  "relative flex flex-col rounded-md border bg-card p-6 sm:p-7",
                  p.recommended ? "border-[3px] border-lima shadow-[0_0_0_6px_rgba(232,253,101,0.25)]" : "border-border",
                )}
              >
                {p.recommended && (
                  <span className="absolute -top-3.5 left-7 rounded-none bg-lima px-3 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-ciruela">
                    Recomendado
                  </span>
                )}
                <h3 className="font-display text-3xl font-extrabold">{p.name}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{p.tagline}</p>

                <div className="mt-6">
                  <p className="font-display text-4xl font-extrabold leading-none">
                    {usd(total)}
                    <span className="ml-1.5 text-sm font-medium text-muted-foreground">/ {annual ? "año" : "mes"}</span>
                  </p>
                  {annual && <p className="mt-1 text-xs text-muted-foreground">Equivale a {usd(Math.round((total / 12) * 100) / 100)} por mes</p>}
                  {country && rates && <p className="mt-1 text-xs font-medium text-muted-foreground">≈ {formatLocal(total, country, rates)} / {annual ? "año" : "mes"}</p>}
                  <p className="mt-2 text-xs text-muted-foreground">{usd(p.perSeat)} por colaborador · mín. {usd(p.minimum)}</p>
                </div>

                <button
                  type="button"
                  onClick={() => selectPlanAndScroll(p.name)}
                  className={cn(
                    "mt-6 w-full rounded-none px-5 py-3.5 text-sm font-semibold transition-opacity hover:opacity-90",
                    p.recommended ? "bg-lima text-ciruela" : "bg-ciruela text-crema",
                  )}
                >
                  {p.cta}
                </button>

                <ul className="mt-6 flex-1 space-y-2.5 text-sm">
                  {p.includes.map((f) => (
                    <li key={f} className="flex gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-ciruela" />
                      <span className={cn(f.startsWith("Todo lo de") && "font-semibold")}>{f}</span>
                    </li>
                  ))}
                </ul>

                <p className="mt-6 flex items-center gap-2 border-t border-border pt-4 text-sm font-medium">
                  <Users className="h-4 w-4 text-ciruela" /> {p.admins} admins · líderes ilimitados
                </p>
              </article>
            );
          })}
        </div>

        {/* Empresas */}
        <div className="mt-5 flex flex-col items-start gap-3 rounded-md bg-ciruela px-6 py-5 text-crema sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm sm:text-base">
            <span className="font-display text-lg font-extrabold text-lima">Empresas.</span> ¿Tu compañía cuenta con más de 200 colaboradores? ¡Hablemos y lo armamos a medida!
          </p>
          <button
            type="button"
            onClick={() => selectPlanAndScroll("Empresas (+200)")}
            className="shrink-0 rounded-none border-2 border-lima px-5 py-2.5 text-sm font-semibold text-lima transition-colors hover:bg-lima hover:text-ciruela"
          >
            Hablar con ventas
          </button>
        </div>

        {/* Tabla comparativa */}
        <div className="mt-10 text-center">
          <button
            type="button"
            aria-expanded={showTable}
            onClick={() => setShowTable((v) => !v)}
            className="inline-flex items-center gap-2 rounded-none border border-border px-5 py-2.5 text-sm font-semibold transition-colors hover:border-ciruela/40"
          >
            {showTable ? "Ocultar comparación" : "Ver comparación completa"}
            <ChevronDown className={cn("h-4 w-4 transition-transform", showTable && "rotate-180")} />
          </button>
        </div>
        {showTable && (
          <div className="mt-6 overflow-x-auto rounded-3xl border border-border">
            <table className="w-full min-w-[620px] text-sm">
              <thead>
                <tr className="border-b border-border bg-crema/60 dark:bg-card">
                  <th className="px-5 py-4 text-left font-semibold">Qué incluye</th>
                  {PRICING_PLANS.map((p) => (
                    <th key={p.id} className={cn("px-4 py-4 text-center font-display text-base font-extrabold", p.recommended && "bg-lima/40")}>{p.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {COMPARISON.map((row) => (
                  <tr key={row.label} className="border-b border-border last:border-0">
                    <td className="px-5 py-3">{row.label}</td>
                    {row.values.map((v, i) => (
                      <td key={i} className={cn("px-4 py-3 text-center", PRICING_PLANS[i].recommended && "bg-lima/15")}>
                        {v === true ? <Check className="mx-auto h-4 w-4 text-ciruela" aria-label="Incluido" />
                          : v === false ? <Minus className="mx-auto h-4 w-4 text-muted-foreground/60" aria-label="No incluido" />
                            : <span className="font-medium">{v}</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Condiciones */}
        <div className="mx-auto mt-8 max-w-2xl space-y-1 text-center text-xs text-muted-foreground">
          <p>Setup inicial de {usd(SETUP_FEE)} por única vez en Esencial y Pro, bonificado con pago anual. Incluido en HUMA+.</p>
          <p>El pago anual equivale a {ANNUAL_MONTHS} meses. El valor en moneda local es aproximado y puede variar según el tipo de cambio vigente.</p>
        </div>
      </div>
    </section>
  );
}
