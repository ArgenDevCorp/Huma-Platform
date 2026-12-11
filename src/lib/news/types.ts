/** Company news (portal "Novedades"): HR writes, employees read published posts. */
export type CompanyPost = {
  id: string;
  title: string;
  /** Safe Markdown subset (see ./markdown). */
  body: string;
  pinned: boolean;
  publishedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
};

export const POST_TITLE_MAX = 160;
export const POST_BODY_MAX = 20000;

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const strOrNull = (v: unknown) => (typeof v === "string" && v ? v : null);

export function toCompanyPost(v: unknown): CompanyPost {
  const r = (v && typeof v === "object" ? v : {}) as Raw;
  return {
    id: str(r.id),
    title: str(r.title),
    body: str(r.body),
    pinned: r.pinned === true,
    publishedAt: strOrNull(r.publishedAt),
    createdAt: strOrNull(r.createdAt),
    updatedAt: strOrNull(r.updatedAt),
  };
}

export const toCompanyPosts = (v: unknown): CompanyPost[] =>
  (Array.isArray(v) ? v : []).map(toCompanyPost).filter((p) => p.id !== "");

/** Who manages company news: owners and admins, and members with Inicio at edit. */
export const canManageNews = (isOrgAdmin: boolean, homeAccess: string | undefined) =>
  isOrgAdmin || homeAccess === "edit";

/** "15 de julio de 2026" / "July 15, 2026" for a timestamp ("" when missing or invalid). */
export function formatPostDate(iso: string | null, lang: "es" | "en"): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(d);
}
