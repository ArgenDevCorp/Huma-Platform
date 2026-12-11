import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * PL-08/OPS-13: theme, language and menu moved to "Mi cuenta". Old links (and Humi answers
 * already shown) still open `/dashboard/settings/preferences`: send them to the same block,
 * keeping the part they pointed to (#appearance, #language, #menu) when the browser has it.
 */
export const Route = createFileRoute("/dashboard/settings/preferences")({
  beforeLoad: ({ location }) => {
    throw redirect({
      to: "/dashboard/account",
      hash: location.hash || "preferences",
      replace: true,
    });
  },
});
