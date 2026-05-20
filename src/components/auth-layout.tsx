import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

export function AuthLayout({ title, subtitle, children, footer }: {
  title: string; subtitle: string; children: ReactNode; footer?: ReactNode;
}) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="flex flex-col justify-between px-8 py-10">
        <Link to="/" className="flex items-center gap-2">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground font-bold">H</div>
          <span className="text-lg font-semibold tracking-tight">HUMA</span>
        </Link>
        <div className="mx-auto w-full max-w-sm">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{subtitle}</p>
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-6 text-center text-sm text-muted-foreground">{footer}</div>}
        </div>
        <p className="text-xs text-muted-foreground">© 2026 HUMA Labs</p>
      </div>
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-primary/90 via-primary to-primary/70 lg:block">
        <div className="absolute inset-0 opacity-30" style={{ backgroundImage: "radial-gradient(circle at 20% 20%, white 1px, transparent 1px), radial-gradient(circle at 80% 60%, white 1px, transparent 1px)", backgroundSize: "40px 40px" }} />
        <div className="relative flex h-full flex-col justify-end p-12 text-primary-foreground">
          <blockquote className="text-2xl font-medium leading-relaxed">
            "HUMA gave our People team space to actually think. The dashboards are quietly powerful."
          </blockquote>
          <p className="mt-4 text-sm text-primary-foreground/80">Marta C. — Head of People, Northwind</p>
        </div>
      </div>
    </div>
  );
}
