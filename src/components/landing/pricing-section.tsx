import { useEffect, useMemo, useState } from "react";
import * as SliderPrimitive from "@radix-ui/react-slider";
import { Check, ChevronDown, Minus, Users } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MIDDLE_SECTION, SectionHeader, StickerButton } from "@/components/landing/section-header";
import { HandCircle } from "@/components/brand";
import { selectPlanAndScroll } from "@/components/landing/contact-section";
import { COUNTRIES, formatLocal, getExchangeRates, type FxRates } from "@/lib/fx";
import {
  ANNUAL_MONTHS,
  COMPARISON,
  MAX_SEATS,
  PRICING_PLANS,
  SETUP_FEE,
  annualTotal,
  monthlyTotal,
  usd,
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
    return () => {
      alive = false;
    };
  }, []);
  const country = useMemo(
    () => COUNTRIES.find((c) => c.code === countryCode) ?? null,
    [countryCode],
  );
  const rate = country && rates ? rates.rates[country.currency] : null;
  const annual = billing === "anual";
  const setSeatsSafe = (v: number) =>
    setSeats(Math.min(MAX_SEATS, Math.max(1, Math.round(v) || 1)));

  return (
    <section
      id="precios"
      className={cn(MIDDLE_SECTION, "huma-soft-alt scroll-mt-[84px] overflow-hidden")}
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <SectionHeader
          tag="Precios"
          before="Precios simples, que "
          highlight="crecen"
          after=" con tu equipo"
        >
          <span className="font-semibold text-ciruela dark:text-crema">
            Precios claros. Como tiene que ser.
          </span>{" "}
          Pagás según cuántas personas tiene tu equipo. Sin letra chica.
        </SectionHeader>

        {/* Clientes Fundadores: bloque ciruela con la etiqueta torcida que se sale del cuadro. */}
        <div className="relative mx-auto mt-14 flex max-w-4xl flex-col items-start gap-6 bg-ciruela px-6 pb-7 pt-9 text-crema sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <span className="absolute -top-4 left-5 -rotate-[4deg] bg-rosa px-4 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-ciruela shadow-[3px_3px_0_0_#E8FD65]">
            Clientes fundadores
          </span>
          <div className="max-w-xl">
            <p className="font-display text-2xl leading-snug">
              Buscamos 5 empresas para construir HUMA juntas.
            </p>
            <p className="mt-2 text-sm leading-relaxed text-crema/80">
              Vos nos contás qué funciona y qué falta. Nosotras te damos 30% de descuento durante un
              año. Un trato justo.
            </p>
          </div>
          <StickerButton onClick={() => selectPlanAndScroll("Clientes Fundadores")}>
            Quiero ser parte
          </StickerButton>
        </div>

        {/* Calculadora: se lee como una frase, sin cajas. */}
        <div className="mx-auto mt-16 max-w-3xl text-center">
          <div className="flex flex-wrap items-center justify-center gap-3">
            <div
              role="radiogroup"
              aria-label="Forma de pago"
              className="inline-flex border border-ciruela/20 bg-white p-1 dark:bg-card"
            >
              {(["mensual", "anual"] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  role="radio"
                  aria-checked={billing === b}
                  onClick={() => setBilling(b)}
                  className={cn(
                    "px-5 py-2 text-sm font-semibold transition-colors",
                    billing === b
                      ? "bg-ciruela text-crema"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {b === "mensual" ? "Mensual" : "Anual"}
                </button>
              ))}
            </div>
            <span
              className={cn(
                "rotate-[5deg] bg-lima px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-ciruela transition-all",
                annual ? "scale-100 opacity-100" : "scale-75 opacity-0",
              )}
              aria-hidden={!annual}
            >
              2 meses gratis
            </span>
          </div>

          <p className="mt-10 font-display text-3xl leading-snug sm:text-4xl">
            Somos un equipo de{" "}
            <span className="relative mx-4 inline-block">
              <label htmlFor="seats" className="sr-only">
                Cantidad de colaboradores
              </label>
              <input
                id="seats"
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_SEATS}
                value={seats}
                onChange={(e) => setSeatsSafe(Number(e.target.value))}
                className="relative z-10 w-[3.2ch] bg-transparent text-center font-extrabold tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
              <HandCircle
                className="absolute -inset-x-4 -inset-y-2 h-[calc(100%+1rem)] w-[calc(100%+2rem)] text-rosa"
                width={2.5}
              />
            </span>{" "}
            personas
          </p>
          <div className="mx-auto mt-6 max-w-xl">
            <SeatsSlider value={seats} onChange={setSeatsSafe} />
          </div>
          <div className="mx-auto mt-1 flex max-w-xl justify-between text-[11px] text-muted-foreground">
            <span>1</span>
            <span>{MAX_SEATS}</span>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-3 gap-y-2">
            <span className="text-sm font-medium">🌎 Ver los precios en</span>
            <Select value={countryCode} onValueChange={setCountryCode}>
              <SelectTrigger className="w-56 -rotate-1 border-ciruela/30 bg-white dark:bg-card">
                <SelectValue placeholder="Seleccioná tu país" />
              </SelectTrigger>
              <SelectContent>
                {COUNTRIES.map((c) => (
                  <SelectItem key={c.code} value={c.code}>
                    {c.flag} {c.name} ({c.currency})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {country && rate ? (
              <span className="w-full text-xs text-muted-foreground">
                1 USD = {rate.toLocaleString("es-AR", { maximumFractionDigits: 2 })}{" "}
                {country.currency}
              </span>
            ) : null}
          </div>
        </div>

        {seats >= MAX_SEATS && (
          <p className="mx-auto mt-4 max-w-3xl bg-rosa/30 px-4 py-3 text-center text-sm font-medium">
            ¿Más de 200 colaboradores?{" "}
            <button
              type="button"
              onClick={() => selectPlanAndScroll("Empresas (+200)")}
              className="font-semibold underline underline-offset-2"
            >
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
                  p.recommended
                    ? "border-[3px] border-lima shadow-[0_0_0_6px_rgba(232,253,101,0.25)]"
                    : "border-border",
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
                    <span className="ml-1.5 text-sm font-medium text-muted-foreground">
                      / {annual ? "año" : "mes"}
                    </span>
                  </p>
                  {annual && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Equivale a {usd(Math.round((total / 12) * 100) / 100)} por mes
                    </p>
                  )}
                  {country && rates && (
                    <p className="mt-1 text-xs font-medium text-muted-foreground">
                      ≈ {formatLocal(total, country, rates)} / {annual ? "año" : "mes"}
                    </p>
                  )}
                  <p className="mt-2 text-xs text-muted-foreground">
                    {usd(p.perSeat)} por colaborador · mín. {usd(p.minimum)}
                  </p>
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
            <span className="font-display text-lg font-extrabold text-lima">Empresas.</span> ¿Tu
            compañía cuenta con más de 200 colaboradores? ¡Hablemos y lo armamos a medida!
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
            <ChevronDown
              className={cn("h-4 w-4 transition-transform", showTable && "rotate-180")}
            />
          </button>
        </div>
        {showTable && (
          <div className="mt-6 overflow-x-auto border border-ciruela/15">
            <table className="w-full min-w-[620px] text-sm">
              <thead>
                <tr className="border-b border-border bg-crema/60 dark:bg-card">
                  <th className="px-5 py-4 text-left font-semibold">Qué incluye</th>
                  {PRICING_PLANS.map((p) => (
                    <th
                      key={p.id}
                      className={cn(
                        "px-4 py-4 text-center font-display text-base font-extrabold",
                        p.recommended && "bg-lima/40",
                      )}
                    >
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {COMPARISON.map((row) => (
                  <tr key={row.label} className="border-b border-border last:border-0">
                    <td className="px-5 py-3">{row.label}</td>
                    {row.values.map((v, i) => (
                      <td
                        key={i}
                        className={cn(
                          "px-4 py-3 text-center",
                          PRICING_PLANS[i].recommended && "bg-lima/15",
                        )}
                      >
                        {v === true ? (
                          <Check className="mx-auto h-4 w-4 text-ciruela" aria-label="Incluido" />
                        ) : v === false ? (
                          <Minus
                            className="mx-auto h-4 w-4 text-muted-foreground/60"
                            aria-label="No incluido"
                          />
                        ) : (
                          <span className="font-medium">{v}</span>
                        )}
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
          <p>
            Setup inicial de {usd(SETUP_FEE)} por única vez en Esencial y Pro, bonificado con pago
            anual. Incluido en HUMA+.
          </p>
          <p>
            El pago anual equivale a {ANNUAL_MONTHS} meses. El valor en moneda local es aproximado y
            puede variar según el tipo de cambio vigente.
          </p>
        </div>
      </div>
    </section>
  );
}
