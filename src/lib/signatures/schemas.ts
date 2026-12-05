/** zod inputs of the B6 server functions (docs/B6-DESIGN.md §7.2). */
import { z } from "zod";

/** Derived link token: 43 base64url characters. Anything else is `invalid` without a query. */
export const SIGNATURE_TOKEN = /^[A-Za-z0-9_-]{43}$/;

const token = z.string().max(200);
const sha256 = z.string().regex(/^[0-9a-f]{64}$/);

export const signatureTokenInput = z.object({ token });

export const verifyOtpInput = z.object({ token, code: z.string().regex(/^[0-9]{6}$/) });

export const signInput = z.object({
  token,
  documentSha256: sha256,
  signedName: z
    .string()
    .trim()
    .min(3)
    .max(150)
    .refine((v) => !/[\r\n]/.test(v)),
  consentLocale: z.enum(["es", "en"]),
  consentText: z.string().min(20).max(4000),
  accepted: z.literal(true),
});

export const declineInput = z.object({
  token,
  reason: z.string().trim().min(3).max(1000),
});

const uuid = z.string().uuid();

export const previewRecipientsInput = z.object({ employeeIds: z.array(uuid).min(1).max(200) });

export const recipientInput = z.object({ recipientId: uuid });

export const issueLinkInput = z.object({
  recipientId: uuid,
  expiresInDays: z.number().int().min(1).max(90).default(30),
});
