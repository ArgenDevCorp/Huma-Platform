import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { HumaLogo } from "@/components/huma-logo";
import { HeroDecor } from "@/components/hero-decor";

export function AuthLayout({ title, subtitle, children, footer }: {
  title: string; subtitle: string; children: ReactNode; footer?: ReactNode;
}) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Left — form */}
      <div className="relative flex flex-col justify-between overflow-hidden px-8 py-10">
        <HeroDecor className="-z-10 opacity-70" />
        <div className="relative flex items-center justify-between">
          <Link to="/" className="flex items-center">
            <HumaLogo size="md" />
          </Link>
          <ThemeToggle />
        </div>
        <div className="relative mx-auto w-full max-w-sm">
          <h1 className="text-5xl font-black uppercase tracking-tight text-[#3b1758] dark:text-[#e9d5ff] sm:text-6xl">
            {title}
          </h1>
          <p className="mt-3 text-base text-muted-foreground">{subtitle}</p>
          <div className="mt-10">{children}</div>
          {footer && <div className="mt-6 text-center text-sm text-muted-foreground">{footer}</div>}
        </div>
        <p className="relative text-xs text-muted-foreground">© 2026 HUMA Labs</p>
      </div>

      {/* Right — institutional pane */}
      <div
        className="relative hidden overflow-hidden lg:block"
        style={{
          background:
            "linear-gradient(135deg, #dbf4d6 0%, #c9b5f0 35%, #8d64c6 75%, #6e1b87 100%)",
        }}
      >
        <div
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              "radial-gradient(circle at 20% 20%, white 1px, transparent 1px), radial-gradient(circle at 80% 60%, white 1px, transparent 1px)",
            backgroundSize: "40px 40px",
          }}
        />
        <div className="pointer-events-none absolute -left-20 top-10 h-[420px] w-[420px] rounded-full bg-white/25 blur-3xl" />
        <div className="pointer-events-none absolute -right-10 bottom-10 h-[380px] w-[380px] rounded-full bg-[#dbf4d6]/35 blur-3xl" />
        <svg
          className="absolute inset-0 h-full w-full opacity-25"
          viewBox="0 0 800 1000"
          preserveAspectRatio="none"
          aria-hidden
        >
          <path
            d="M-40 380 C 180 240 380 540 600 360 S 900 180 1000 320"
            fill="none"
            stroke="white"
            strokeWidth="2"
          />
          <path
            d="M-40 620 C 200 460 420 760 640 580 S 900 400 1000 520"
            fill="none"
            stroke="white"
            strokeWidth="2"
          />
        </svg>

        <div className="relative flex h-full flex-col justify-end p-12 text-white">
          <p className="text-xs font-bold uppercase tracking-[0.4em] text-white/80">
            HUMA · Cultura que escucha
          </p>
          <p className="mt-6 text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
            Las empresas que escuchan, crecen.
          </p>
          <p className="mt-4 text-lg leading-relaxed text-white/90">
            HUMA convierte cada voz de tu equipo en claridad, cultura y mejores
            decisiones — desde el primer día de onboarding hasta el próximo
            aniversario.
          </p>
        </div>
      </div>
    </div>
  );
}
