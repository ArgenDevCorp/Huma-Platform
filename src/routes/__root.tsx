import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect } from "react";

import { Toaster } from "@/components/ui/sonner";

import appCss from "../styles.css?url";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          Go home
        </Link>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: import("@tanstack/react-router").ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold">Esta pantalla no se pudo abrir</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Probá de nuevo. Si vuelve a pasar, sacale una captura a este mensaje así lo revisamos:
        </p>
        <p className="mt-3 break-words rounded-md bg-muted px-3 py-2 font-mono text-xs">
          {(error as Error)?.message || String(error)}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Probar de nuevo
          </button>
          <button
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-muted"
          >
            Recargar la página
          </button>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "HUMA — Entendé cómo se siente tu empresa por dentro" },
      {
        name: "description",
        content: "Plataforma de RRHH para onboarding, clima laboral y analítica de personas.",
      },
      { property: "og:title", content: "HUMA — Plataforma de RRHH" },
      {
        property: "og:description",
        content: "Onboarding, clima laboral y analítica de personas en un solo lugar.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        // Brief de marca: Bricolage Grotesque (títulos) y Area Normal (textos).
        // Area Normal es una fuente comercial: si no está instalada se usa Inter.
        href: "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400..800&family=Inter:wght@400;500;600;700&display=swap",
      },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "apple-touch-icon", href: "/favicon.svg" },
      { rel: "stylesheet", href: appCss },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  useEffect(() => {
    // Aplica el tema guardado en Ajustes (claro / oscuro).
    try {
      const raw = localStorage.getItem("huma-theme");
      const theme = raw ? (JSON.parse(raw) as string) : "light";
      document.documentElement.classList.toggle("dark", theme === "dark");
    } catch {
      document.documentElement.classList.remove("dark");
    }
  }, []);
  useEffect(() => {
    // Si se publicó una versión nueva mientras la pestaña estaba abierta, las pantallas que
    // todavía no se cargaron apuntan a archivos viejos y no abren: se recarga una vez para traer
    // la versión actual.
    const onPreloadError = (e: Event) => {
      e.preventDefault();
      if (sessionStorage.getItem("huma-reloaded-for-update")) return;
      sessionStorage.setItem("huma-reloaded-for-update", "1");
      window.location.reload();
    };
    window.addEventListener("vite:preloadError", onPreloadError);
    const clear = window.setTimeout(
      () => sessionStorage.removeItem("huma-reloaded-for-update"),
      10_000,
    );
    return () => {
      window.removeEventListener("vite:preloadError", onPreloadError);
      window.clearTimeout(clear);
    };
  }, []);
  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
      <Toaster position="top-right" richColors />
    </QueryClientProvider>
  );
}
