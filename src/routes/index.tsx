import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { HumaLogo } from "@/components/huma-logo";
import { BrandPointer, HandCircle, HandUnderline } from "@/components/brand";
import { cn } from "@/lib/utils";
import { MODULES, ModuleCard } from "@/components/landing/module-cards";
import { ContactSection } from "@/components/landing/contact-section";
import { PricingSection } from "@/components/landing/pricing-section";
import { AboutSection } from "@/components/landing/about-section";
import { MIDDLE_SECTION, SectionHeader } from "@/components/landing/section-header";
import { SOCIAL } from "@/components/landing/social";

export const Route = createFileRoute("/")({
  component: Landing,
  head: () => ({
    meta: [
      { title: "HUMA — Recursos Humanos, más simple. Más inteligente." },
      {
        name: "description",
        content:
          "HUMA conecta onboarding, tu base de colaboradores, legajos, documentos, encuestas y analytics de RRHH en un solo lugar.",
      },
      { property: "og:title", content: "HUMA — Recursos Humanos, más simple. Más inteligente." },
      {
        property: "og:description",
        content: "Gestioná cada etapa de la experiencia de tus colaboradores desde un solo lugar.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

/* ============== NAV ============== */

function useScrollProgress() {
  const [p, setP] = useState(0);
  useEffect(() => {
    const onScroll = () => {
      const h = document.documentElement;
      const total = h.scrollHeight - h.clientHeight;
      setP(total > 0 ? Math.min(1, Math.max(0, h.scrollTop / total)) : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return p;
}

/** Alto visible debajo del menú fijo: cada sección entra en una pantalla en escritorio. */
export const SCREEN =
  "scroll-mt-[84px] lg:flex lg:min-h-[calc(100svh-84px)] lg:flex-col lg:justify-center";

function smoothScrollTo(id: string) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

function Nav() {
  const progress = useScrollProgress();
  const handle = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    smoothScrollTo(id);
  };
  return (
    <header className="sticky top-0 z-40 border-b border-ciruela/15 bg-white/90 backdrop-blur-md dark:border-crema/10 dark:bg-[#24102D]/90">
      <div className="mx-auto flex h-20 max-w-7xl items-center justify-between gap-2 px-4 sm:px-6">
        <Link to="/" className="flex shrink-0 items-center" aria-label="huma, inicio">
          {/* En celulares el logo grande y los dos botones no entran en una sola fila */}
          <span className="sm:hidden">
            <HumaLogo size="sm" />
          </span>
          <span className="hidden sm:inline-flex">
            <HumaLogo size="md" />
          </span>
        </Link>
        <nav className="hidden items-center gap-8 text-base font-medium lg:flex">
          <a
            href="#modulos"
            onClick={handle("modulos")}
            className="font-display transition-opacity hover:opacity-70"
          >
            Producto
          </a>
          <a
            href="#precios"
            onClick={handle("precios")}
            className="font-display transition-opacity hover:opacity-70"
          >
            Precios
          </a>
          <a
            href="#nosotros"
            onClick={handle("nosotros")}
            className="font-display transition-opacity hover:opacity-70"
          >
            Quiénes somos
          </a>
          <a
            href="#contacto"
            onClick={handle("contacto")}
            className="font-display transition-opacity hover:opacity-70"
          >
            Contacto
          </a>
        </nav>
        <div className="flex items-center gap-1.5 sm:gap-3">
          {/* Al pasar, en vez de un fondo se dibuja el óvalo a mano de la marca. */}
          <Link
            to="/login"
            className="group relative inline-flex h-10 items-center px-2 text-xs font-semibold sm:px-4 sm:text-sm"
          >
            <span className="relative z-10">Soy Humate</span>
            <HandCircle
              className="huma-draw absolute inset-x-0 -inset-y-0.5 h-[calc(100%+4px)] w-full text-rosa"
              width={2}
            />
          </Link>
          <Button
            onClick={() => smoothScrollTo("contacto")}
            className="h-10 rounded-none px-3 text-xs font-semibold sm:px-6 sm:text-sm"
          >
            Quiero ser parte
          </Button>
        </div>
      </div>

      {/* Avance de lectura: línea rosa recta que crece a medida que se baja. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px]">
        <div
          className="h-full bg-rosa transition-[width] duration-150 ease-out"
          style={{ width: `${progress * 100}%` }}
        />
      </div>
    </header>
  );
}

/* ============== HERO ============== */

function Hero() {
  return (
    <section className={cn("huma-hero-gradient relative overflow-hidden text-ciruela", SCREEN)}>
      <div className="mx-auto w-full max-w-6xl px-6 py-20 sm:py-24 lg:py-10">
        <div className="max-w-3xl">
          <h1 className="text-[2.6rem] leading-[1.08] sm:text-6xl lg:text-[4.2rem]">
            El{" "}
            <span className="relative inline-block">
              software ideal
              <HandUnderline
                className="absolute -bottom-2 left-[2%] h-3 w-[96%] text-rosa sm:-bottom-3 sm:h-4"
                width={3}
              />
            </span>{" "}
            para gestionar a tus equipos de{" "}
            <span className="relative inline-block">
              <BrandPointer className="absolute -left-9 top-[0.18em] h-6 w-6 sm:-left-11 sm:h-8 sm:w-8" />
              forma
            </span>{" "}
            <span className="relative inline-block whitespace-nowrap">
              simple y humana.
              <HandCircle
                className="absolute -inset-x-[6%] -inset-y-[28%] h-[156%] w-[112%] text-rosa"
                width={3}
              />
            </span>
          </h1>
          <p className="mt-8 max-w-xl text-lg leading-relaxed text-ciruela/85">
            Centralizá tus procesos de RR.HH., transformá datos en claridad y liberá tiempo para
            acompañar a las personas de tu empresa.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => smoothScrollTo("contacto")}
              className="border border-ciruela bg-rosa px-6 py-3 text-sm font-medium text-ciruela transition-colors hover:bg-[#ffb3d4]"
            >
              Quiero asesoramiento
            </button>
            <button
              type="button"
              onClick={() => smoothScrollTo("modulos")}
              className="border border-ciruela bg-ciruela px-6 py-3 text-sm font-medium text-white transition-opacity hover:opacity-90"
            >
              Ver soluciones
            </button>
          </div>
        </div>
      </div>
      {/* "Conocé más" en lima, abajo a la derecha, como en la propuesta */}
      <button
        type="button"
        onClick={() => smoothScrollTo("modulos")}
        className="absolute bottom-8 right-6 border border-ciruela bg-lima px-6 py-3 text-sm font-medium text-ciruela transition-transform hover:-translate-y-0.5 sm:right-10"
      >
        Conocé más
      </button>
    </section>
  );
}

/* ============== MÓDULOS ============== */

function ModulesSection() {
  return (
    <section id="modulos" className={cn(MIDDLE_SECTION, SCREEN, "lg:py-10")}>
      <div className="mx-auto w-full max-w-6xl px-6">
        <SectionHeader
          tag="Producto"
          before="HUMA te acompaña en "
          highlight="cada etapa."
          className="mb-8"
        >
          Gestioná cada etapa de la experiencia de tus colaboradores desde un solo lugar.
        </SectionHeader>

        <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {MODULES.map((m) => (
            <ModuleCard key={m.name} m={m} />
          ))}
        </div>
      </div>
    </section>
  );
}

/* ============== CONTACTANOS (FINAL) ============== */

// Atributos de la marca como etiquetas rectas apenas giradas (manual, pág. 31).
const VALUE_TAGS = [
  { label: "Cercanía", cls: "bg-rosa text-ciruela -rotate-6" },
  { label: "Inteligencia", cls: "bg-lima text-ciruela rotate-3" },
  { label: "Orden", cls: "bg-ciruela text-white ring-1 ring-white/40 -rotate-2" },
  { label: "Comprensión", cls: "bg-celeste text-ciruela rotate-2" },
  { label: "Guía", cls: "bg-lima text-ciruela -rotate-3" },
  { label: "Innovador", cls: "bg-white text-rosa rotate-6" },
  { label: "Humano", cls: "bg-rosa text-ciruela -rotate-1" },
];

function FinalCTA() {
  return (
    <section
      id="contactanos"
      className={cn("relative overflow-hidden bg-ciruela py-24 sm:py-28", "scroll-mt-[84px]")}
    >
      <div className="relative mx-auto max-w-5xl px-6 text-center text-crema">
        <div aria-hidden className="mx-auto mb-12 flex max-w-xl flex-wrap justify-center gap-2">
          {VALUE_TAGS.map((v) => (
            <span
              key={v.label}
              className={cn(
                "px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] transition-transform duration-300 hover:-translate-y-1 hover:rotate-0",
                v.cls,
              )}
            >
              {v.label}
            </span>
          ))}
        </div>
        <h2 className="text-4xl leading-tight sm:text-6xl">
          Llevá calma y claridad a tu equipo,
          <br />
          <span className="text-lima">
            sumate vos también a{" "}
            <span className="relative inline-block">
              HUMA.
              <HandCircle
                className="absolute -inset-x-[14%] -inset-y-[24%] h-[148%] w-[128%] text-rosa"
                width={2.5}
              />
            </span>
          </span>
        </h2>

        {(SOCIAL.linkedin || SOCIAL.instagram) && (
          <div className="mt-12 flex flex-wrap items-center justify-center gap-3">
            {SOCIAL.linkedin && (
              <SocialLink href={SOCIAL.linkedin} label="Seguinos en LinkedIn">
                <LinkedinIcon />
              </SocialLink>
            )}
            {SOCIAL.instagram && (
              <SocialLink href={SOCIAL.instagram} label="Seguinos en Instagram">
                <InstagramIcon />
              </SocialLink>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function SocialLink({
  href,
  label,
  children,
}: {
  href: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-2 border border-white/40 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white hover:text-ciruela"
    >
      {children}
      {label}
    </a>
  );
}

function LinkedinIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
      <rect x="2" y="2" width="20" height="20" rx="4" fill="#0A66C2" />
      <path
        fill="#fff"
        d="M7.2 9.6h2.2v8H7.2v-8Zm1.1-3.4a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6Zm3.1 3.4h2.1v1.1h.03c.3-.55 1.05-1.15 2.17-1.15 2.3 0 2.73 1.5 2.73 3.45v4.6h-2.2v-4.08c0-.97-.02-2.22-1.36-2.22-1.36 0-1.57 1.05-1.57 2.15v4.15h-2.2v-8Z"
      />
    </svg>
  );
}

function InstagramIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
      <defs>
        <radialGradient id="igGrad" cx="30%" cy="110%" r="120%">
          <stop offset="0%" stopColor="#FED576" />
          <stop offset="30%" stopColor="#F47133" />
          <stop offset="60%" stopColor="#BC3081" />
          <stop offset="100%" stopColor="#4C63D2" />
        </radialGradient>
      </defs>
      <rect x="2" y="2" width="20" height="20" rx="6" fill="url(#igGrad)" />
      <circle cx="12" cy="12" r="4.2" fill="none" stroke="#fff" strokeWidth="1.8" />
      <circle cx="17.3" cy="6.7" r="1.2" fill="#fff" />
    </svg>
  );
}

function Footer() {
  return (
    <footer className="border-t border-border py-10">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 text-sm text-muted-foreground md:flex-row">
        <div className="flex flex-col items-center gap-3 sm:flex-row">
          <HumaLogo size="sm" />
          <p>© 2026 HUMA Labs. Gestión de personas, hecha por personas.</p>
        </div>
        <div className="flex gap-6">
          {SOCIAL.linkedin && (
            <a
              href={SOCIAL.linkedin}
              target="_blank"
              rel="noreferrer"
              className="hover:text-foreground"
            >
              LinkedIn
            </a>
          )}
          {SOCIAL.instagram && (
            <a
              href={SOCIAL.instagram}
              target="_blank"
              rel="noreferrer"
              className="hover:text-foreground"
            >
              Instagram
            </a>
          )}
          <Link to="/privacidad" className="hover:text-foreground">
            Privacidad
          </Link>
          <Link to="/terminos" className="hover:text-foreground">
            Términos
          </Link>
          <Link to="/seguridad" className="hover:text-foreground">
            Seguridad
          </Link>
        </div>
      </div>
    </footer>
  );
}

function Landing() {
  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <main>
        <Hero />
        <ModulesSection />
        <PricingSection />
        <AboutSection className={SCREEN} />
        <ContactSection />
        <FinalCTA />
      </main>
      <Footer />
    </div>
  );
}
