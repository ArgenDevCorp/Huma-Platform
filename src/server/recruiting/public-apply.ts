import { z } from "zod";
import { setResponseHeader } from "@tanstack/react-start/server";
import { serverEnv } from "@/server/env";
import { hashLinkToken, newDerivedLink } from "@/server/links";
import { clientIp } from "@/server/request-ip";
import { consumeRateLimit, hashIp } from "@/server/security/rate-limit";
import { resolveTurnstileConfig, verifyTurnstile } from "@/server/security/turnstile";
import { createAdminClient } from "@/server/supabase";
import { logoPublicUrl } from "@/server/admin/branding";
import { fetchPortalProfile } from "./careers-read";
import { readCareersSource } from "@/lib/recruiting/careers-seo";
import { CONTACT_FIELDS, readContactFields } from "@/lib/recruiting/posting-facts";

const slug = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const input = z.object({
  orgSlug: slug,
  jobSlug: slug,
  requestId: z.guid(),
  firstName: z.string().min(1).max(120),
  lastName: z.string().min(1).max(120),
  email: z.string().email().max(254),
  questionsVersion: z.coerce.number().int().positive(),
  privacyVersion: z.coerce.number().int().positive(),
  privacyAccepted: z.enum(["true", "false"]).transform((value) => value === "true"),
  turnstileToken: z.string().max(2048).optional(),
  answers: z.record(z.string(), z.union([z.string().max(4000), z.boolean(), z.null()])),
  /** P1.6 contact values; the RPC decides which are asked and whether they are valid. */
  contact: z.partialRecord(z.enum(CONTACT_FIELDS), z.string().max(300)).optional(),
  /** P0.7 origin: a value outside the closed list is dropped, never an error. */
  source: z
    .string()
    .optional()
    .catch(undefined)
    .transform((value) => readCareersSource(value)),
});

const definition = z.object({
  questionsVersion: z.number().int().positive(),
  privacyVersion: z.number().int().positive(),
  privacyNotice: z.string(),
  questions: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      required: z.boolean(),
      type: z.enum(["short_text", "long_text", "single_choice", "yes_no"]),
      options: z.array(z.string()).optional(),
    }),
  ),
  contactFields: z.unknown().optional().transform(readContactFields),
});

const status = z.object({
  status: z.enum([
    "check_email",
    "ready",
    "confirmed",
    "link_unavailable",
    "job_closed",
    "invalid",
    "form_changed",
    "request_conflict",
    "rate_limited",
    "unavailable",
  ]),
  fields: z.record(z.string(), z.string()).optional(),
  retryAfter: z.number().int().positive().optional(),
  confirmedAt: z.string().optional(),
  jobTitle: z.string().optional(),
  organizationName: z.string().optional(),
  orgSlug: z.string().optional(),
  logoPath: z.string().nullish(),
});
const unavailable = { status: "unavailable" } as const;

function preventCaching() {
  setResponseHeader("Cache-Control", "private, no-store");
  setResponseHeader("Referrer-Policy", "no-referrer");
  setResponseHeader("X-Robots-Tag", "noindex, nofollow");
}

function captchaConfig() {
  return resolveTurnstileConfig({
    appEnv: serverEnv.appEnv,
    siteKey: serverEnv.turnstileSiteKey,
    secretKey: serverEnv.turnstileSecretKey,
  });
}

/**
 * Verification mails per sender IP, company and 24-hour window, on top of the per-minute and
 * per-hour limits: the daily caps per posting and per company in the database are shared, so
 * one sender must not be able to fill them alone (review round 3). Counted only after the
 * captcha passes, and per company so a shared IP is not locked out everywhere.
 */
const MAIL_RULE_PER_IP_DAY = { max: 20, windowSeconds: 86400 };

export async function getDefinition(orgSlug: string, jobSlug: string) {
  preventCaching();
  const config = captchaConfig();
  if (config.status !== "enabled") return null;
  const db = createAdminClient();
  try {
    // Public GET that runs the posting-acceptance query: throttled like the careers list.
    const subject = await hashIp(clientIp(), serverEnv.linkSigningSecret);
    if (
      !(await consumeRateLimit(db, "careers.definition", subject, [
        { max: 120, windowSeconds: 60 },
      ]))
    )
      return null;
  } catch {
    return null;
  }
  const { data, error } = await db.rpc("recruiting_public_apply_definition", {
    p_org_slug: orgSlug,
    p_job_slug: jobSlug,
  });
  if (error || !data) return null;
  // Paused by the abuse protection: the page says so instead of showing the form.
  if (z.object({ paused: z.literal(true) }).safeParse(data).success)
    return { paused: true } as const;
  const parsed = definition.safeParse(data);
  return parsed.success ? { ...parsed.data, turnstileSiteKey: config.siteKey } : null;
}

export async function captureApplication(form: FormData) {
  preventCaching();
  const fields = Object.fromEntries(form);
  const file = fields.file ?? fields.cv;
  // Anonymous CV uploads stay off in the pilot: without a scanner they would be stored as
  // not_scanned and downloadable. They open once the ClamAV adapter (B10 C3) is configured.
  if (file instanceof File && file.size > 0)
    return { status: "invalid", fields: { cv: "unavailable" } } as const;
  let answers: unknown;
  let contact: unknown;
  try {
    if (typeof fields.answers !== "string" || fields.answers.length > 16384)
      return { status: "invalid" } as const;
    answers = JSON.parse(fields.answers);
    if (fields.contact !== undefined) {
      if (typeof fields.contact !== "string" || fields.contact.length > 2048)
        return { status: "invalid" } as const;
      contact = JSON.parse(fields.contact);
    }
  } catch {
    return { status: "invalid" } as const;
  }
  const parsed = input.safeParse({ ...fields, answers, contact });
  if (!parsed.success) return { status: "invalid" } as const;
  const payload = parsed.data;
  try {
    const db = createAdminClient();
    const ip = clientIp();
    const ipHash = await hashIp(ip, serverEnv.linkSigningSecret);
    if (
      !(await consumeRateLimit(db, "careers.apply", ipHash, [
        { max: 10, windowSeconds: 60 },
        { max: 60, windowSeconds: 3600 },
      ]))
    ) {
      return { status: "rate_limited", retryAfterSeconds: 60 } as const;
    }
    const config = captchaConfig();
    if (config.status !== "enabled") return unavailable;
    const verification = await verifyTurnstile(payload.turnstileToken, {
      secretKey: config.secretKey,
      remoteIp: ip,
    });
    if (!verification.ok) return { status: "captcha_error" } as const;
    const mailSubject = await hashIp(`${ip ?? ""}#${payload.orgSlug}`, serverEnv.linkSigningSecret);
    if (!(await consumeRateLimit(db, "careers.apply.mail", mailSubject, [MAIL_RULE_PER_IP_DAY]))) {
      return { status: "rate_limited", retryAfterSeconds: 3600 } as const;
    }

    const link = await newDerivedLink("recruiting_public_apply");
    const { data, error } = await db.rpc("recruiting_capture_public_application_with_mail", {
      p_org_slug: payload.orgSlug,
      p_job_slug: payload.jobSlug,
      p_request_id: payload.requestId,
      p_token_hash: link.tokenHash,
      p_nonce: link.nonce,
      p_first_name: payload.firstName,
      p_last_name: payload.lastName,
      p_email: payload.email,
      p_questions_version: payload.questionsVersion,
      p_privacy_version: payload.privacyVersion,
      p_privacy_accepted: payload.privacyAccepted,
      p_answers: payload.answers,
      p_source: payload.source ?? null,
      p_contact: payload.contact ?? null,
    });
    if (error) return unavailable;
    const { retryAfter, ...result } = status.parse(data);
    return { ...result, retryAfterSeconds: retryAfter };
  } catch {
    return unavailable;
  }
}

async function resolveApplicationLink(token: string, confirm: boolean) {
  preventCaching();
  try {
    const db = createAdminClient();
    const scope = confirm ? "careers.confirm" : "careers.inspect";
    const subject = await hashIp(clientIp(), serverEnv.linkSigningSecret);
    if (!(await consumeRateLimit(db, scope, subject, [{ max: 30, windowSeconds: 60 }])))
      return { status: "rate_limited" } as const;
    const { data, error } = await db.rpc(
      confirm ? "recruiting_confirm_public_application" : "recruiting_inspect_public_application",
      { p_token_hash: await hashLinkToken(token) },
    );
    if (error) return unavailable;
    // The logo path becomes the public URL of the org-branding object (B9).
    const { logoPath, ...result } = status.parse(data);
    const answer = logoPath ? { ...result, logoUrl: logoPublicUrl(logoPath) } : result;
    return { ...answer, ...(await portalExtras(answer.status, answer.orgSlug)) };
  } catch {
    return unavailable;
  }
}

/**
 * Accent, typical response time (P1.7) and company contact for the live link's screens, read
 * from the portal profile: nothing when the portal is off (the screens keep their plain form).
 */
async function portalExtras(
  kind: string,
  orgSlug: string | undefined,
): Promise<{ accent?: string; responseDays?: number; contactEmail?: string }> {
  if ((kind !== "ready" && kind !== "confirmed") || !orgSlug) return {};
  try {
    const profile = await fetchPortalProfile(orgSlug);
    if (!profile) return {};
    const { accent, responseDays, contactEmail } = profile.branding;
    return {
      ...(accent ? { accent } : {}),
      ...(responseDays ? { responseDays } : {}),
      ...(contactEmail ? { contactEmail } : {}),
    };
  } catch {
    return {};
  }
}

export const inspectApplication = (token: string) => resolveApplicationLink(token, false);
export const confirmApplication = (token: string) => resolveApplicationLink(token, true);

export async function resendApplication(token: string) {
  preventCaching();
  try {
    const db = createAdminClient();
    const subject = await hashIp(clientIp(), serverEnv.linkSigningSecret);
    if (
      !(await consumeRateLimit(db, "careers.resend", subject, [
        { max: 5, windowSeconds: 60 },
        MAIL_RULE_PER_IP_DAY,
      ]))
    ) {
      return { status: "rate_limited", retryAfterSeconds: 60 } as const;
    }
    const replacement = await newDerivedLink("recruiting_public_apply");
    const { data, error } = await db.rpc("recruiting_rotate_public_application_token_with_mail", {
      p_token_hash: await hashLinkToken(token),
      p_new_token_hash: replacement.tokenHash,
      p_nonce: replacement.nonce,
    });
    if (error) return unavailable;
    const result = status.parse(data);
    switch (result.status) {
      case "check_email":
      case "link_unavailable":
      case "job_closed":
        return { status: result.status };
      case "rate_limited":
        return { status: result.status, retryAfterSeconds: result.retryAfter ?? 60 };
      default:
        return unavailable;
    }
  } catch {
    return unavailable;
  }
}
