import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { HumaLogo } from "@/components/huma-logo";
import { HeroDecor } from "@/components/hero-decor";

export function AuthLayout({ title, subtitle, children, footer, greeting }: {
  title: string; subtitle: string; children: ReactNode; footer?: ReactNode; greeting?: ReactNode;
}) {
  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-2">
      {/* Left — form with organic blobs */}
      <div className="relative flex flex-col justify-between overflow-hidden px-8 py-10">
        <HeroDecor className="opacity-80" />
        {/* Extra brand-tinted blobs for stronger identity on the left pane */}
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          <div
            className="absolute -top-24 -left-20 h-[420px] w-[420px] rounded-full opacity-40 blur-3xl"
            style={{ background: "radial-gradient(circle, #6e1b87 0%, transparent 70%)" }}
          />
          <div
            className="absolute bottom-[-120px] right-[-80px] h-[460px] w-[460px] rounded-full opacity-35 blur-3xl"
            style={{ background: "radial-gradient(circle, #8d64c6 0%, transparent 70%)" }}
          />
          <div
            className="absolute top-1/3 right-1/4 h-[320px] w-[320px] rounded-full opacity-30 blur-3xl"
            style={{ background: "radial-gradient(circle, #dbf4d6 0%, transparent 70%)" }}
          />
          <div
            className="absolute bottom-1/4 left-1/3 h-[260px] w-[260px] rounded-full opacity-25 blur-3xl"
            style={{ background: "radial-gradient(circle, #d4e0cc 0%, transparent 70%)" }}
          />
        </div>

        <div className="relative z-10 flex items-center">
          <Link to="/" className="flex items-center">
            <HumaLogo size="md" />
          </Link>
        </div>
        <div className="relative z-10 mx-auto w-full max-w-sm">
          {greeting}
          <h1 className="text-5xl font-black uppercase tracking-tight text-[#3b1758] sm:text-6xl">
            {title}
          </h1>
          <p className="mt-3 text-base text-muted-foreground">{subtitle}</p>
          <div className="mt-10">{children}</div>
          {footer && <div className="mt-6 text-center text-sm text-muted-foreground">{footer}</div>}
        </div>
        <p className="relative z-10 text-xs text-muted-foreground">© 2026 HUMA Labs</p>
      </div>

      {/* Right — institutional pane (blobs + degradés + líneas orgánicas) */}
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

        {/* Organic curved lines — subtle depth */}
        <svg
          aria-hidden
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox="0 0 800 1000"
          preserveAspectRatio="none"
          fill="none"
        >
          <path
            d="M -50 220 C 180 120, 420 360, 700 200 S 920 480, 850 720"
            stroke="rgba(255,255,255,0.35)"
            strokeWidth="1.4"
          />
          <path
            d="M -80 520 C 220 420, 380 700, 680 580 S 900 820, 820 980"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="1.2"
          />
          <path
            d="M 60 60 C 260 220, 460 80, 760 260"
            stroke="rgba(219,244,214,0.45)"
            strokeWidth="1"
          />
          <path
            d="M -40 820 C 220 760, 460 920, 780 760"
            stroke="rgba(255,255,255,0.18)"
            strokeWidth="1"
          />
        </svg>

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
