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
 * or paused by the abuse protection). Same as private.recruiting_posting_accepts_public_apply plus
 * the abuse pause (public_apply_paused_until): during a pause the public page shows no form and
 * says applications are paused (recruiting_public_apply_definition answers {"paused": true}).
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

/**
 * The posting editor's notice about the application form. Only once both have loaded: no form
 * yet → "create it" with a link to the form tab; no posting either → "save the posting first"
 * without that link (recruiting_save_public_form answers posting_required before the posting).
 */
export function postingFormNotice(state: {
  formLoaded: boolean;
  hasForm: boolean;
  postingLoaded: boolean;
  hasPosting: boolean;
}): { key: "atsUi.posting.noForm" | "atsUi.posting.noPostingYet"; goToForm: boolean } | null {
  if (!state.formLoaded || state.hasForm) return null;
  if (state.postingLoaded && !state.hasPosting) {
    return { key: "atsUi.posting.noPostingYet", goToForm: false };
  }
  return { key: "atsUi.posting.noForm", goToForm: true };
}

/**
 * ATS-08: whether "Publicar" / "Guardar cambios" (save published) is available. A posting goes
 * from unpublished to published only on an open vacancy; one already published keeps its content
 * editable while the vacancy is paused (it stays off the portal until the vacancy is resumed).
 * Same rule as recruiting_save_job_posting.
 */
export function canSavePublished(jobStatus: string, published: boolean): boolean {
  return jobStatus === "open" || (jobStatus === "paused" && published);
}
