import { HandPlus, HandUnderline } from "@/components/brand";
import { HumaIsotype } from "@/components/huma-logo";
import { CARD, MIDDLE_SECTION, SectionHeader } from "@/components/landing/section-header";
import { SocialStickers } from "@/components/landing/social";
import { cn } from "@/lib/utils";

const FOUNDERS = [
  {
    name: "Tati",
    from: "Viene de Recursos Humanos",
    text: "Trabajó en people experience, clima y cultura, siempre con un mismo objetivo: crear lugares de trabajo de los que las personas quieran ser parte, y experiencias que dejen una huella en su historia.",
    tags: ["People experience", "Clima", "Cultura"],
  },
  {
    name: "Ailu",
    from: "Viene del mundo de los datos",
    text: "Diseña dashboards y transforma información en decisiones, con una mirada analítica pero humana. Su calidez y sus ganas de ser parte de la solución hacen que los números siempre tengan un propósito.",
    tags: ["Dashboards", "Datos", "Decisiones"],
  },
];

/**
 * Quiénes somos: la historia de Tati y Ailu. Las dos tarjetas son iguales (mismo fondo, tamaño
 * y sticker con el nombre); el cierre retoma el bloque ciruela del manual y suma las redes.
 */
export function AboutSection({ className }: { className?: string }) {
  return (
    <section id="nosotros" className={cn(MIDDLE_SECTION, className)}>
      <div className="mx-auto w-full max-w-6xl px-6">
        <SectionHeader
          tag="Quiénes somos"
          before="Creamos HUMA porque nos importan "
          highlight="las personas."
        >
          Somos Tati y Ailu. Venimos de mundos distintos, pero siempre miramos lo mismo: a las
          personas detrás de cada número y de cada proceso.
        </SectionHeader>

        <div className="relative mx-auto mt-14 grid max-w-4xl gap-10 sm:grid-cols-2 sm:gap-8">
          {FOUNDERS.map((f) => (
            <article
              key={f.name}
              className={cn(
                "relative flex flex-col px-6 pb-6 pt-10 transition-transform duration-300 hover:-translate-y-1",
                CARD,
              )}
            >
              <span className="absolute -top-5 left-5 -rotate-[4deg] bg-rosa px-5 py-1.5 font-display text-2xl font-extrabold text-ciruela shadow-[3px_3px_0_0_#E8FD65]">
                {f.name}
              </span>
              <p className="text-xs font-bold uppercase tracking-[0.14em]">{f.from}</p>
              <p className="mt-3 text-sm leading-relaxed text-ciruela/85 dark:text-crema/85">
                {f.text}
              </p>
              <div className="mt-auto flex flex-wrap gap-2 pt-5">
                {f.tags.map((t) => (
                  <span
                    key={t}
                    className="border border-ciruela/20 bg-crema px-2.5 py-1 text-xs font-medium dark:bg-transparent"
                  >
                    {t}
                  </span>
                ))}
              </div>
            </article>
          ))}
          {/* El "+" a mano entre las dos: dos mundos que se suman. */}
          <HandPlus className="absolute left-1/2 top-1/2 hidden h-12 w-12 -translate-x-1/2 -translate-y-1/2 text-rosa sm:block" />
        </div>

        {/* Cierre en bloque ciruela, como en las aplicaciones del manual. */}
        <div className="mx-auto mt-12 flex max-w-4xl flex-col items-center gap-4 bg-ciruela px-6 py-8 text-center text-crema sm:flex-row sm:text-left">
          <HumaIsotype variant="negativo" className="h-9 w-12 shrink-0" />
          <p className="font-display text-xl leading-snug sm:text-2xl">
            Juntas creamos HUMA: la claridad de los datos y la calidez de RR.HH.,{" "}
            <span className="relative inline-block text-lima">
              en una misma plataforma.
              <HandUnderline
                className="absolute -bottom-1.5 left-0 h-2.5 w-full text-rosa"
                width={2}
              />
            </span>
          </p>
        </div>

        <SocialStickers className="mt-10" />
      </div>
    </section>
  );
}
