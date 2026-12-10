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
import { useLocalizedDocumentTitle } from "@/lib/document-title";
import { SERVER_LANG, translate, useT } from "@/lib/i18n";

import appCss from "../styles.css?url";

function NotFoundComponent() {
  const { t } = useT();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold">{t("shell.notFound.title")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{t("shell.notFound.body")}</p>
        <Link
          to="/"
          className="mt-6 inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          {t("shell.notFound.goHome")}
        </Link>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: import("@tanstack/react-router").ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  const { t } = useT();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold">{t("shell.error.title")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t("shell.error.body")}</p>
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
            {t("shell.error.retry")}
          </button>
          <button
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-muted"
          >
            {t("shell.error.reload")}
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
      { title: translate("shell.meta.title") },
      {
        name: "description",
        content: translate("shell.meta.description"),
      },
      { property: "og:title", content: translate("shell.meta.ogTitle") },
      {
        property: "og:description",
        content: translate("shell.meta.ogDescription"),
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        // Brand brief: Bricolage Grotesque (titles) and Area Normal (body text).
        // Area Normal is a commercial font: if it is not installed, Inter is used.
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
  // The server always renders in Spanish (the i18n server snapshot); useT() switches the
  // attribute to the reader's language on the client. Never "en" for Spanish content.
  return (
    <html lang={SERVER_LANG}>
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
  // Keeps <html lang> in step with the language actually shown, on every page.
  useT();
  useLocalizedDocumentTitle();
  useEffect(() => {
    // Applies the theme saved in Settings (light / dark).
    try {
      const raw = localStorage.getItem("huma-theme");
      const theme = raw ? (JSON.parse(raw) as string) : "light";
      document.documentElement.classList.toggle("dark", theme === "dark");
    } catch {
      document.documentElement.classList.remove("dark");
    }
  }, []);
  useEffect(() => {
    // If a new version was published while the tab was open, screens that
    // have not loaded yet point to old files and do not open: reload once to fetch
    // the current version.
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
