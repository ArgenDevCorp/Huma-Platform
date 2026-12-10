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

/**
 * Why a vacancy's posting is (not) public. Mirrors public.recruiting_public_postings, plus
 * `no_apply`: the posting is visible on the careers portal but nobody can apply (public apply off
 * or paused by the abuse protection). Same check as private.recruiting_posting_accepts_public_apply.
 */
export type PostingVisibility =
  | "public"
  | "no_apply"
  | "portal_off"
  | "not_published"
  | "not_open"
  | "expired";

/** Why a visible posting takes no applications (the form is checked per posting, apart). */
export type ApplyBlock = "apply_off" | "apply_paused";

export function applyBlock(
  links: Pick<RecruitingPublicLinks, "publicApplyEnabled" | "publicApplyPausedUntil"> | undefined,
  now = Date.now(),
): ApplyBlock | undefined {
  if (!links) return undefined;
  if (!links.publicApplyEnabled) return "apply_off";
  if (links.publicApplyPausedUntil && Date.parse(links.publicApplyPausedUntil) > now) {
    return "apply_paused";
  }
  return undefined;
}

export function postingVisibility(
  links:
    | Pick<
        RecruitingPublicLinks,
        "publicCareersEnabled" | "publicApplyEnabled" | "publicApplyPausedUntil"
      >
    | undefined,
  posting: Pick<RecruitingPostingLink, "published" | "closesAt"> | undefined,
  jobStatus: string,
  now = Date.now(),
): PostingVisibility {
  if (!posting?.published) return "not_published";
  if (jobStatus !== "open") return "not_open";
  if (posting.closesAt && Date.parse(posting.closesAt) <= now) return "expired";
  if (!links?.publicCareersEnabled) return "portal_off";
  if (applyBlock(links, now)) return "no_apply";
  return "public";
}

/** The posting page is reachable (Copy / Open make sense), with or without applications. */
export const isPostingVisible = (visibility: PostingVisibility) =>
  visibility === "public" || visibility === "no_apply";
