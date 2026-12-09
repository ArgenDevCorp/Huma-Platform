import type {
  RecruitingPostingLink,
  RecruitingPublicLinks,
} from "@/lib/recruiting-links.functions";

/** Absolute URL of a public path in the current deployment (staging and production differ). */
export function absoluteUrl(path: string): string {
  if (typeof window === "undefined") return path;
  return new URL(path, window.location.origin).toString();
}

export const careersPath = (orgSlug: string) => `/careers/${orgSlug}`;
export const postingPath = (orgSlug: string, jobSlug: string) => `/careers/${orgSlug}/${jobSlug}`;

/** Why a vacancy's posting is (not) public. Mirrors public.recruiting_public_postings. */
export type PostingVisibility = "public" | "portal_off" | "not_published" | "not_open" | "expired";

export function postingVisibility(
  links: Pick<RecruitingPublicLinks, "publicCareersEnabled"> | undefined,
  posting: Pick<RecruitingPostingLink, "published" | "closesAt"> | undefined,
  jobStatus: string,
  now = Date.now(),
): PostingVisibility {
  if (!posting?.published) return "not_published";
  if (jobStatus !== "open") return "not_open";
  if (posting.closesAt && Date.parse(posting.closesAt) <= now) return "expired";
  if (!links?.publicCareersEnabled) return "portal_off";
  return "public";
}
