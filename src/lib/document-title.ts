import { type AnyRoute, useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";

import { useT } from "@/lib/i18n";

type HeadMeta = { title?: unknown } | undefined;

/** Returns the `title` entry of a route `head()` result, if any. */
export function titleFromHead(head: { meta?: HeadMeta[] } | undefined): string | undefined {
  const entry = head?.meta?.find((m) => typeof m?.title === "string");
  return entry?.title as string | undefined;
}

/**
 * Route `head()` functions call translate() with the module-level language,
 * so the server (and the first client render) compute the title in Spanish
 * and it never changes when the user picks another language. This hook
 * re-runs the deepest route's head() with the current language and updates
 * document.title on language change and on every navigation.
 */
export function useLocalizedDocumentTitle(): void {
  const { lang } = useT();
  const router = useRouter();
  const matches = useRouterState({ select: (s) => s.matches });

  useEffect(() => {
    for (let i = matches.length - 1; i >= 0; i--) {
      const match = matches[i];
      const route = (router.routesById as unknown as Record<string, AnyRoute | undefined>)[
        match.routeId
      ];
      const head = route?.options.head;
      if (!head) continue;
      try {
        const title = titleFromHead(
          head({
            matches,
            match,
            params: match.params,
            loaderData: match.loaderData,
          } as never) as { meta?: HeadMeta[] } | undefined,
        );
        if (title) {
          document.title = title;
          return;
        }
      } catch {
        return;
      }
    }
  }, [lang, matches, router]);
}
