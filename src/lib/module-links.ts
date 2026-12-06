import { APP_MODULES, type AppModule, type ModuleAccess } from "@/lib/people/types";

/**
 * Screens that are not a module of their own: visible when any of these modules is not `none`.
 * The org chart reads the roster, so payroll or records view is enough (B13, decision A.2).
 */
export const PATH_MODULES: Record<string, readonly AppModule[]> = {
  "org-chart": ["payroll", "records"],
  // B22: "Personas" (list and profile) with payroll or records view.
  people: ["payroll", "records"],
};

/** Module a dashboard path belongs to (`/dashboard/<module>...`), or null for other paths. */
export function moduleForPath(path: string): AppModule | null {
  const match = /^\/dashboard\/([^/?#]+)/.exec(path);
  if (!match) return null;
  const segment = match[1];
  return (APP_MODULES as readonly string[]).includes(segment) ? (segment as AppModule) : null;
}

/** Whether a link to `path` should be shown: hidden only when its module access is "none". */
export function canFollowLink(access: ModuleAccess, path: string): boolean {
  const segment = /^\/dashboard\/([^/?#]+)/.exec(path)?.[1];
  const anyOf = segment ? PATH_MODULES[segment] : undefined;
  if (anyOf) return anyOf.some((m) => access[m] !== undefined && access[m] !== "none");
  const mod = moduleForPath(path);
  return mod === null || access[mod] !== "none";
}
