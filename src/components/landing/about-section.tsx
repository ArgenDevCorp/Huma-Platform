import { HumaIsotype } from "@/components/huma-logo";
import { CARD, MIDDLE_SECTION, SectionHeader } from "@/components/landing/section-header";
import { cn } from "@/lib/utils";

const FOUNDERS = [
  {
    name: "Tati",
    from: "Viene de Recursos Humanos",
    text: "Trabajó en people experience, clima y cultura, siempre con un mismo objetivo: crear lugares de trabajo de los que las personas quieran ser parte, y experiencias que dejen una huella en su historia.",
  },
  {
    name: "Ailu",
    from: "Viene del mundo de los datos",
    text: "Diseña dashboards y transforma información en decisiones, con una mirada analítica pero humana. Su calidez y sus ganas de ser parte de la solución hacen que los números siempre tengan un propósito.",
  },
];

/** Quiénes somos: la historia de Tati y Ailu, con el mismo encabezado y tarjetas que el resto. */
export function AboutSection({ className }: { className?: string }) {
  return (
    <section id="nosotros" className={cn(MIDDLE_SECTION, className)}>
      <div className="mx-auto w-full max-w-6xl px-6">
        <SectionHeader tag="Quiénes somos" before="Creamos HUMA porque nos importan " highlight="las personas.">
          Somos Tati y Ailu. Venimos de mundos distintos, pero siempre miramos lo mismo: a las personas detrás de cada número y de cada proceso.
        </SectionHeader>

        {/* Las dos tarjetas son iguales: mismo fondo, tamaño y estilo. */}
        <div className="mx-auto mt-10 grid max-w-4xl gap-4 sm:grid-cols-2">
          {FOUNDERS.map((f) => (
            <article key={f.name} className={cn("flex flex-col p-6", CARD)}>
              <div className="flex items-center gap-3">
                <span className="grid h-12 w-12 shrink-0 place-items-center bg-rosa font-display text-2xl font-extrabold text-ciruela">{f.name[0]}</span>
                <div>
                  <p className="font-display text-2xl leading-none">{f.name}</p>
                  <p className="mt-1 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{f.from}</p>
                </div>
              </div>
              <p className="mt-5 text-sm leading-relaxed text-ciruela/85 dark:text-crema/85">{f.text}</p>
            </article>
          ))}
        </div>

        <div className="mx-auto mt-8 flex max-w-4xl items-center justify-center gap-4 text-center">
          <HumaIsotype variant="principal" className="h-7 w-10 shrink-0" />
          <p className="text-lg leading-relaxed">
            Juntas creamos HUMA: la claridad de los datos y la calidez de RR.HH., en una misma plataforma.
          </p>
        </div>
      </div>
    </section>
  );
}
