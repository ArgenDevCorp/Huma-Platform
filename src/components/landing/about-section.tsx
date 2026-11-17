import { HumaIsotype } from "@/components/huma-logo";
import { BrandPointer, HandCircle, HandUnderline } from "@/components/brand";
import { cn } from "@/lib/utils";

const FOUNDERS = [
  {
    name: "Tati",
    from: "Viene de Recursos Humanos",
    card: "bg-rosa",
    initial: "bg-ciruela text-rosa",
    tag: "bg-ciruela text-white",
    text: "Trabajó en people experience, clima y cultura, siempre con un mismo objetivo: crear lugares de trabajo de los que las personas quieran ser parte, y experiencias que dejen una huella en su historia.",
  },
  {
    name: "Ailu",
    from: "Viene del mundo de los datos",
    card: "bg-lima",
    initial: "bg-ciruela text-lima",
    tag: "bg-rosa text-ciruela",
    text: "Diseña dashboards y transforma información en decisiones, con una mirada analítica pero humana. Su calidez y sus ganas de ser parte de la solución hacen que los números siempre tengan un propósito.",
  },
];

/** Quiénes somos: la historia de Tati y Ailu, con los recursos gráficos del manual. */
export function AboutSection({ className }: { className?: string }) {
  return (
    <section id="nosotros" className={cn("relative overflow-hidden bg-white py-20 text-ciruela dark:bg-[#2D1338] dark:text-crema", className)}>
      <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-6 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <span className="inline-block bg-ciruela px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-lima">Quiénes somos</span>
          <h2 className="mt-5 text-4xl leading-[1.08] sm:text-5xl">
            Creamos HUMA porque nos importan{" "}
            <span className="relative inline-block whitespace-nowrap">
              las personas.
              <HandCircle className="absolute -inset-x-[8%] -inset-y-[26%] h-[152%] w-[116%] text-rosa" width={2.5} />
            </span>
          </h2>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-ciruela/85 dark:text-crema/85">
            Somos Tati y Ailu. Venimos de mundos distintos, pero siempre miramos lo mismo: a las personas detrás de cada número y de cada proceso.
          </p>
          <div className="mt-8 flex items-start gap-4 border-l-2 border-rosa pl-5">
            <HumaIsotype variant="principal" className="mt-1 h-8 w-12" />
            <p className="text-lg leading-relaxed">
              Juntas creamos HUMA: la{" "}
              <span className="relative inline-block">
                claridad de los datos
                <HandUnderline className="absolute -bottom-1.5 left-0 h-2.5 w-full text-rosa" width={2.5} />
              </span>{" "}
              y la{" "}
              <span className="relative inline-block">
                calidez de RR.HH.
                <HandUnderline className="absolute -bottom-1.5 left-0 h-2.5 w-full text-rosa" width={2.5} />
              </span>
              , en una misma plataforma.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {FOUNDERS.map((f, i) => (
            <article key={f.name} className={cn("relative flex flex-col p-6 text-ciruela", f.card, i === 1 && "sm:mt-12")}>
              {i === 0 && <BrandPointer className="absolute -right-3 -top-3 h-8 w-8" />}
              <div className="flex items-center gap-3">
                <span className={cn("grid h-12 w-12 place-items-center font-display text-2xl font-extrabold", f.initial)}>{f.name[0]}</span>
                <div>
                  <p className="font-display text-2xl font-extrabold leading-none">{f.name}</p>
                  <span className={cn("mt-1.5 inline-block px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em]", f.tag)}>{f.from}</span>
                </div>
              </div>
              <p className="mt-5 text-sm leading-relaxed">{f.text}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
