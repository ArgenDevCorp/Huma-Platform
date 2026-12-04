import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { HumaLogo } from "@/components/huma-logo";

// Páginas legales (Privacidad, Términos, Seguridad). Texto base: revisarlo con asesoría
// legal antes de usarlo con clientes.
export const LEGAL_UPDATED = "30/10/2026";
export const LEGAL_CONTACT = "opsbyhuma@gmail.com";

export function LegalPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-5">
          <Link to="/" aria-label="huma, inicio">
            <HumaLogo size="sm" />
          </Link>
          <nav className="flex gap-5 text-sm text-muted-foreground">
            <Link
              to="/privacidad"
              className="hover:text-foreground"
              activeProps={{ className: "font-semibold text-foreground" }}
            >
              Privacidad
            </Link>
            <Link
              to="/terminos"
              className="hover:text-foreground"
              activeProps={{ className: "font-semibold text-foreground" }}
            >
              Términos
            </Link>
            <Link
              to="/seguridad"
              className="hover:text-foreground"
              activeProps={{ className: "font-semibold text-foreground" }}
            >
              Seguridad
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-6 py-14">
        <h1 className="text-5xl">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">Última actualización: {LEGAL_UPDATED}</p>
        <p className="mt-6 text-lg leading-relaxed">{intro}</p>
        <div className="mt-10 space-y-8 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-extrabold [&_li]:leading-relaxed [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
          {children}
        </div>
        <p className="mt-14 border-t border-border pt-6 text-sm text-muted-foreground">
          ¿Dudas sobre este documento? Escribinos a{" "}
          <a className="font-medium text-primary hover:underline" href={`mailto:${LEGAL_CONTACT}`}>
            {LEGAL_CONTACT}
          </a>
          .
        </p>
      </main>
    </div>
  );
}
