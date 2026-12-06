/** zod inputs of the buddy server functions (the RPCs validate everything again). */
import { z } from "zod";
import { MAX_KIT_BODY, MAX_KIT_LINKS, MAX_KIT_TITLE } from "./types";

const uuid = z.string().uuid();

/** https only, no spaces, no userinfo in the host (same rule as save_onboarding_buddy_kit). */
const KIT_URL = /^https:\/\/[^\s/?#@]+\S*$/;

export function isKitUrl(value: string): boolean {
  // eslint-disable-next-line no-control-regex
  return value.length <= 2000 && KIT_URL.test(value) && !/[\u0000-\u001f\u007f]/.test(value);
}

const singleLine = (v: string) => !/[\r\n]/.test(v);

export const assignBuddyInput = z.object({ employeeId: uuid, buddyEmployeeId: uuid });
export const endBuddyInput = z.object({ employeeId: uuid });

export const kitLinkInput = z.object({
  label: z.string().trim().min(1).max(120).refine(singleLine),
  url: z.string().trim().refine(isKitUrl),
});

export const saveKitInput = z.object({
  title: z.string().trim().max(MAX_KIT_TITLE).refine(singleLine),
  body: z.string().max(MAX_KIT_BODY),
  links: z.array(kitLinkInput).max(MAX_KIT_LINKS),
});
export type SaveKitInput = z.input<typeof saveKitInput>;

export const kitFileIdInput = z.object({ fileId: uuid });

/** Derived link token: 43 base64url chars (B4). */
export const KIT_TOKEN = /^[A-Za-z0-9_-]{43}$/;
export const kitTokenInput = z.object({ token: z.string().regex(KIT_TOKEN) });
export const kitFileTokenInput = z.object({ token: z.string().regex(KIT_TOKEN), fileId: uuid });

export const buddySuggestionsInput = z.object({ employeeId: uuid });
