/** Onboarding buddy (B13 part B): shapes shared by the server functions and the screens. */

export type OnboardingBuddy = {
  /** Assignment row id. */
  id: string;
  /** The new hire. */
  employeeId: string;
  buddyEmployeeId: string;
  buddyName: string;
  assignedAt: string;
  notifiedAt: string | null;
};

export type BuddyCandidate = {
  id: string;
  name: string;
  position: string | null;
  /** Without a work mail the buddy cannot be assigned (decision 6). */
  hasWorkEmail: boolean;
};

export type BuddyOverview = { buddies: OnboardingBuddy[]; candidates: BuddyCandidate[] };

export type BuddyKitLink = { label: string; url: string };

export type BuddyKitFile = {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  scanStatus?: string;
};

export type BuddyKit = {
  title: string;
  body: string;
  links: BuddyKitLink[];
  files: BuddyKitFile[];
  updatedAt: string | null;
};

export const MAX_KIT_LINKS = 20;
export const MAX_KIT_FILES = 10;
export const MAX_KIT_TITLE = 120;
export const MAX_KIT_BODY = 2000;

/** Public kit page (`/k/$token`): company and kit only, nothing about the people. */
export type ResolvedBuddyKit =
  | {
      status: "ok";
      org: { displayName: string; logoUrl: string | null };
      kit: { title: string; body: string; links: BuddyKitLink[] };
      files: BuddyKitFile[];
      expiresAt: string | null;
    }
  | { status: "invalid" | "rate_limited" };

/** B20 decision 23: reason codes of a suggested buddy (never languages, absence types or dates). */
export const BUDDY_SUGGESTION_REASONS = [
  "same_department",
  "same_location",
  "same_modality",
  "shares_language",
  "tenure_sweet_spot",
  "tenure_senior",
  "tenure_recent",
  "same_position",
  "experienced",
  "available",
  "load_1",
  "load_2",
  "away_first_week",
] as const;
export type BuddySuggestionReason = (typeof BUDDY_SUGGESTION_REASONS)[number];

export type BuddySuggestion = {
  employeeId: string;
  name: string;
  position: string | null;
  departmentName: string | null;
  locationName: string | null;
  score: number;
  load: number;
  reasons: BuddySuggestionReason[];
};
