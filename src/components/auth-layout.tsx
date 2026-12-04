import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { HumaIsotype, HumaLogo } from "@/components/huma-logo";
import { HandUnderline } from "@/components/brand";

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
  greeting,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
  greeting?: ReactNode;
}) {
  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-2">
      {/* Izquierda — formulario sobre crema */}
      <div className="relative flex flex-col justify-between gap-10 px-8 py-10">
        <div className="flex items-center">
          <Link to="/" className="flex items-center" aria-label="huma, inicio">
            <HumaLogo size="md" />
          </Link>
        </div>
        <div className="mx-auto w-full max-w-sm">
          {greeting}
          <h1 className="text-5xl sm:text-6xl">{title}</h1>
          <p className="mt-3 text-base text-muted-foreground">{subtitle}</p>
          <div className="mt-10">{children}</div>
          {footer && <div className="mt-6 text-center text-sm text-muted-foreground">{footer}</div>}
          {/* Todavía no hay cuentas reales: se avisa para que nadie espere un mail o un registro. */}
          <p className="mt-6 rounded-xl border border-dashed border-ciruela/30 bg-celeste/20 px-4 py-3 text-xs leading-relaxed text-foreground/80">
            <b>Modo demo:</b> podés entrar con cualquier mail y una contraseña de 6 caracteres o
            más. Las cuentas, el registro y los mails de recuperación todavía no están conectados.
          </p>
        </div>
        <p className="text-xs text-muted-foreground">© 2026 HUMA Labs</p>
      </div>

      {/* Derecha — pieza institucional: fondo lima con la H Unión, como la portada del brief */}
      <div className="relative hidden overflow-hidden bg-lima text-ciruela lg:flex lg:flex-col lg:justify-between lg:p-12">
        <p className="text-xs font-semibold uppercase tracking-[0.28em]">Plataforma de RR.HH.</p>
        <HumaIsotype variant="principal" className="mx-auto h-72 w-72 xl:h-80 xl:w-80" />
        <div>
          <p className="max-w-md font-display text-4xl font-extrabold leading-[1.05] tracking-tight">
            Recursos más simples, inteligentes y{" "}
            <span className="relative inline-block">
              humanos
              <HandUnderline className="absolute -bottom-3 left-0 h-4 w-full text-rosa" />
            </span>
            .
          </p>
        </div>
      </div>
    </div>
  );
}
