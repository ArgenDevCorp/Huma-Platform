import { HandPlus, HandUnderline } from "@/components/brand";
import { HumaIsotype } from "@/components/huma-logo";
import { CARD, MIDDLE_SECTION, SectionHeader } from "@/components/landing/section-header";
import { SocialStickers } from "@/components/landing/social";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

type Founder = {
  name: string;
  /** Neutral initials avatar until the real photo arrives (docs/plan/PENDIENTES-USUARIO.md). */
  initials?: string;
  fromKey: string;
  textKey: string;
  tagKeys: readonly string[];
};

const FOUNDERS: readonly Founder[] = [
  {
    name: "Tati",
    fromKey: "landing.about.tati.from",
    textKey: "landing.about.tati.text",
    tagKeys: [
      "landing.about.tati.tagPeople",
      "landing.about.tati.tagClimate",
      "landing.about.tati.tagCulture",
    ],
  },
  {
    name: "Ailu",
    fromKey: "landing.about.ailu.from",
    textKey: "landing.about.ailu.text",
    tagKeys: [
      "landing.about.ailu.tagDashboards",
      "landing.about.ailu.tagData",
      "landing.about.ailu.tagDecisions",
    ],
  },
  {
    name: "Maximiliano Sincovich",
    initials: "MS",
    fromKey: "landing.about.maxi.from",
    textKey: "landing.about.maxi.text",
    tagKeys: [
      "landing.about.maxi.tagTech",
      "landing.about.maxi.tagProduct",
      "landing.about.maxi.tagHrSoftware",
    ],
  },
];

/**
 * About us: Tati and Ailu's story, plus Maximiliano (co-founder & CTO). Every card is the same
 * (same background, size and name sticker); the closing reuses the manual's plum block and adds
 * the social links.
 */
export function AboutSection({ className }: { className?: string }) {
  const { t } = useT();
  return (
    <section id="about" className={cn(MIDDLE_SECTION, className)}>
      <div className="mx-auto w-full max-w-6xl px-6">
        <SectionHeader
          tag={t("landing.about.tag")}
          before={t("landing.about.before")}
          highlight={t("landing.about.highlight")}
        >
          {t("landing.about.subtitle")}
        </SectionHeader>

        <div className="relative mx-auto mt-14 grid max-w-4xl gap-10 sm:grid-cols-2 sm:gap-8 lg:max-w-6xl lg:grid-cols-3">
          {FOUNDERS.map((f, i) => (
            <article
              key={f.name}
              className={cn(
                "relative flex flex-col px-6 pb-6 pt-10 transition-transform duration-300 hover:-translate-y-1",
                // The third card sits centred under the first two until there is room for three.
                i === 2 &&
                  "sm:col-span-2 sm:mx-auto sm:w-full sm:max-w-md lg:col-span-1 lg:max-w-none",
                CARD,
              )}
            >
              <span
                className={cn(
                  "absolute -top-5 left-5 -rotate-[4deg] whitespace-nowrap bg-rosa px-5 py-1.5 font-display font-extrabold text-ciruela shadow-[3px_3px_0_0_#E8FD65]",
                  // A full name gets a smaller sticker so it stays on one line on phones.
                  f.name.length > 12 ? "text-xl" : "text-2xl",
                )}
              >
                {f.name}
              </span>
              <div className="flex items-center gap-3">
                {f.initials && (
                  <span
                    aria-hidden="true"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-ciruela/20 bg-crema font-display text-base font-extrabold text-ciruela dark:bg-transparent dark:text-crema"
                  >
                    {f.initials}
                  </span>
                )}
                <p className="text-xs font-bold uppercase tracking-[0.14em]">{t(f.fromKey)}</p>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-ciruela/85 dark:text-crema/85">
                {t(f.textKey)}
              </p>
              <div className="mt-auto flex flex-wrap gap-2 pt-5">
                {f.tagKeys.map((tagKey) => (
                  <span
                    key={tagKey}
                    className="border border-ciruela/20 bg-crema px-2.5 py-1 text-xs font-medium dark:bg-transparent"
                  >
                    {t(tagKey)}
                  </span>
                ))}
              </div>
            </article>
          ))}
          {/* The hand-drawn "+" between the cards: worlds that add up. */}
          <HandPlus className="absolute left-1/2 top-[25%] hidden h-12 w-12 -translate-x-1/2 -translate-y-1/2 text-rosa sm:block lg:hidden" />
          <HandPlus className="absolute left-1/3 top-1/2 hidden h-12 w-12 -translate-x-1/2 -translate-y-1/2 text-rosa lg:block" />
          <HandPlus className="absolute left-2/3 top-1/2 hidden h-12 w-12 -translate-x-1/2 -translate-y-1/2 text-rosa lg:block" />
        </div>

        {/* Closing in a plum block, like in the manual's applications. */}
        <div className="mx-auto mt-12 flex max-w-4xl flex-col items-center gap-4 bg-ciruela px-6 py-8 text-center text-crema sm:flex-row sm:text-left">
          <HumaIsotype variant="negative" className="h-9 w-12 shrink-0" />
          <p className="font-display text-xl leading-snug sm:text-2xl">
            {t("landing.about.closing")}{" "}
            <span className="relative inline-block text-lima">
              {t("landing.about.closingHighlight")}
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
