/**
 * Shape of `email_render_context(p_id)` (design §2.6) and of the claimed outbox rows. Parsed
 * leniently: everything the renderer prints is re-validated and escaped there.
 */
import { z } from "zod";

const optText = z
  .string()
  .nullish()
  .transform((v) => v ?? null);

export const renderContextSchema = z.object({
  kind: z.string(),
  templateKey: optText,
  params: z
    .record(z.string(), z.unknown())
    .nullish()
    .transform((v) => v ?? {}),
  org: z
    .object({
      displayName: optText,
      logoPath: optText,
      replyTo: optText,
      timezone: optText,
      locale: optText,
    })
    .nullish()
    .transform((v) => v ?? null),
  recipient: z
    .object({ firstName: optText, locale: optText })
    .nullish()
    .transform((v) => v ?? null),
  template: z
    .object({ subject: z.string(), body: z.string() })
    .nullish()
    .transform((v) => v ?? null),
  link: z
    .object({ purpose: z.string(), nonce: z.string(), expiresAt: optText })
    .nullish()
    .transform((v) => v ?? null),
  variables: z
    .record(z.string(), z.union([z.string(), z.number()]).nullish())
    .nullish()
    .transform((v) => v ?? {}),
  lead: z
    .record(z.string(), z.unknown())
    .nullish()
    .transform((v) => v ?? null),
  // B16 (decision 33): live company blocks referenced by the template body (key → HTML).
  blocks: z
    .record(z.string(), z.string())
    .nullish()
    .transform((v) => v ?? {}),
  // B6: nonce of the live signing code (signature_otp only). The code itself is derived by the
  // worker with LINK_SIGNING_SECRET; it is never in the outbox nor in the database.
  otp: z
    .object({ nonce: z.string(), expiresAt: optText })
    .nullish()
    .transform((v) => v ?? null),
});

export type RenderContext = z.infer<typeof renderContextSchema>;

/** Columns of `email_outbox` the worker uses (rows returned by `email_claim*`). */
export type OutboxRow = {
  id: string;
  organization_id: string | null;
  kind: string;
  to_address: string | null;
  link_table: string | null;
  link_id: string | null;
  link_purpose: string | null;
  attempts: number;
  idempotency_key: string;
};
