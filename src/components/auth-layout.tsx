import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { HumaLogo } from "@/components/huma-logo";
import { HeroDecor } from "@/components/hero-decor";

export function AuthLayout({ title, subtitle, children, footer }: {
  title: string; subtitle: string; children: ReactNode; footer?: ReactNode;
}) {
  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-2">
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

      {/* Right — institutional pane (blobs + degradés, sin líneas) */}
      <div
        className="relative hidden overflow-hidden lg:block"
        style={{
          background:
            "linear-gradient(135deg, #dbf4d6 0%, #c9b5f0 35%, #8d64c6 75%, #6e1b87 100%)",
        }}
      >
        <div className="pointer-events-none absolute -left-24 top-10 h-[460px] w-[460px] rounded-full bg-white/25 blur-3xl" />
        <div className="pointer-events-none absolute -right-16 bottom-10 h-[420px] w-[420px] rounded-full bg-[#dbf4d6]/35 blur-3xl" />
        <div className="pointer-events-none absolute left-1/3 top-1/2 h-[320px] w-[320px] -translate-y-1/2 rounded-full bg-[#8d64c6]/40 blur-3xl" />
        <div className="pointer-events-none absolute right-1/4 top-20 h-[260px] w-[260px] rounded-full bg-white/15 blur-3xl" />

        <div className="relative flex h-full flex-col justify-end p-12 text-white">
          <p className="text-xs font-bold uppercase tracking-[0.4em] text-white/80">
            HUMA · Cultura que escucha
          </p>
          <p className="mt-6 text-3xl font-bold leading-tight tracking-tight sm:text-[2.5rem]">
            HUMA convierte cada voz de tu equipo en claridad desde el primer
            día de onboarding.
          </p>
        </div>
      </div>
    </div>
  );
}
