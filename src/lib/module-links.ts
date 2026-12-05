import { APP_MODULES, type AppModule, type ModuleAccess } from "@/lib/people/types";

/** Module a dashboard path belongs to (`/dashboard/<module>...`), or null for other paths. */
export function moduleForPath(path: string): AppModule | null {
  const match = /^\/dashboard\/([^/?#]+)/.exec(path);
  if (!match) return null;
  const segment = match[1];
  return (APP_MODULES as readonly string[]).includes(segment) ? (segment as AppModule) : null;
}

/** Whether a link to `path` should be shown: hidden only when its module access is "none". */
export function canFollowLink(access: ModuleAccess, path: string): boolean {
  const mod = moduleForPath(path);
  return mod === null || access[mod] !== "none";
}
