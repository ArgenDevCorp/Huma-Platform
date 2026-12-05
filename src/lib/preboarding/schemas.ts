/**
 * Inputs of the public preboarding server functions (design 3.2, 5.4). Only the fields the new
 * hire may fill: never names, work email, position, dates, gender, birth date, bank data or
 * anything health related.
 */
import { z } from "zod";
import { DOC_CATEGORY_SLUGS } from "@/lib/doc-categories";
import { personalPatch, sensitivePatch } from "@/lib/people/schemas";
import { CONSENT_LOCALES } from "./consent";

export const PREBOARDING_TOKEN_MIN = 20;
export const PREBOARDING_TOKEN_MAX = 100;

export const preboardingToken = z.string().min(PREBOARDING_TOKEN_MIN).max(PREBOARDING_TOKEN_MAX);

/** `employee_personal` fields (B2 schemas, same bounds). All optional. */
export const preboardingPersonal = personalPatch
  .pick({
    personalEmail: true,
    phone: true,
    nationality: true,
    residenceCountry: true,
    hasChildren: true,
    childrenCount: true,
    nativeLanguage: true,
    secondaryLanguages: true,
    hasUniversity: true,
    career: true,
  })
  .strict();
export type PreboardingPersonal = z.input<typeof preboardingPersonal>;

/** `employee_sensitive` fields, only for links issued with `collect_sensitive`. No bank data. */
export const preboardingSensitive = sensitivePatch
  .pick({ documentType: true, documentNumber: true, cuil: true, emergencyContacts: true })
  .strict();
export type PreboardingSensitive = z.input<typeof preboardingSensitive>;

export const resolvePreboardingInput = z.object({ token: preboardingToken });

export const consentPreboardingInput = z.object({
  token: preboardingToken,
  accepted: z.literal(true),
  consentVersion: z.string().min(1).max(20),
  locale: z.enum(CONSENT_LOCALES),
});
export type ConsentPreboardingInput = z.input<typeof consentPreboardingInput>;

export const uploadPreboardingFields = z.object({
  token: preboardingToken,
  name: z.string().trim().min(1).max(200),
  category: z.enum(DOC_CATEGORY_SLUGS).default("personal"),
});

export const submitPreboardingInput = z
  .object({
    token: preboardingToken,
    personal: preboardingPersonal.default({}),
    sensitive: preboardingSensitive.optional(),
  })
  .refine((d) => d.personal.hasChildren !== false || d.personal.childrenCount == null, {
    path: ["personal", "childrenCount"],
  })
  .refine((d) => d.personal.hasUniversity !== false || d.personal.career == null, {
    path: ["personal", "career"],
  });
export type SubmitPreboardingInput = z.input<typeof submitPreboardingInput>;

export type ResolvedPreboarding =
  | {
      status: "ok";
      firstName: string;
      orgName: string;
      collectSensitive: boolean;
      consented: boolean;
      uploadsRemaining: number;
      bytesRemaining: number;
    }
  | { status: "invalid" | "completed" | "rate_limited" };
