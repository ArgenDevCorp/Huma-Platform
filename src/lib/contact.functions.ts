/**
 * Landing contact form (B4 T7, decision 12). Public server functions: no `authMiddleware`, the
 * CSRF request middleware still applies. Leads are stored in `public_leads` through the
 * service-role RPC `submit_public_lead`, which also queues the notification to
 * `LEADS_NOTIFY_EMAIL` in the same transaction. Nothing is ever mailed to the submitter.
 *
 * Protections, in order: zod, honeypot (fake success, nothing stored), rate limit per IP,
 * Turnstile verified on the server, consent (required by the schema and by the RPC).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const CONTACT_FORMS = ["hire", "partner"] as const;
export const DEMO_SLOTS = ["morning", "afternoon"] as const;

/** Limits match the `public_leads` checks. */
export const contactInput = z.object({
  form: z.enum(CONTACT_FORMS),
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(254),
  company: z.string().trim().max(160).default(""),
  country: z.string().trim().max(80).default(""),
  phone: z.string().trim().max(40).default(""),
  plan: z.string().trim().max(40).default(""),
  employees: z.string().trim().max(40).default(""),
  source: z.string().trim().max(60).default(""),
  contactMethod: z.string().trim().max(60).default(""),
  timeSlot: z.string().trim().max(60).default(""),
  contribution: z.string().trim().max(1500).default(""),
  comment: z.string().trim().max(1500).default(""),
  demo: z
    .object({
      day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      slot: z.enum(DEMO_SLOTS),
    })
    .nullable()
    .default(null),
  consent: z.literal(true),
  /** Honeypot: hidden from people, bots fill it. */
  website: z.string().max(500).default(""),
  turnstileToken: z.string().max(2048).default(""),
});

export type ContactInput = z.input<typeof contactInput>;
export type ContactErrorCode =
  | "rate_limited"
  | "captcha_missing"
  | "captcha_invalid"
  | "captcha_unavailable"
  | "failed";
export type ContactResult = { ok: true } | { ok: false; code: ContactErrorCode };

/** 5 per 10 minutes and 20 per day per IP. */
export const CONTACT_RATE_LIMITS = [
  { max: 5, windowSeconds: 600 },
  { max: 20, windowSeconds: 86_400 },
];

/**
 * Fields without a column go into `message` as labelled lines for the internal inbox (the
 * RPC accepts a fixed set of keys). Labels are fixed Spanish: the reader is HUMA sales.
 */
export function buildLeadPayload(data: z.output<typeof contactInput>) {
  const lines: [string, string][] = [
    ["Formulario", data.form === "hire" ? "Contratar HUMA" : "Convertirte en Partner"],
    ["¿Cómo nos conociste?", data.source],
    ["¿Cómo preferís que te contactemos?", data.contactMethod],
    ["¿En qué horario?", data.timeSlot],
    ["Aporte", data.contribution],
    ["Comentario", data.comment],
  ];
  const message = lines
    .filter(([, value]) => value.length > 0)
    .map(([label, value]) => `${label}: ${value}`)
    .join("\n")
    .slice(0, 4000);
  const demo = data.form === "hire" ? data.demo : null;
  return {
    form: demo ? ("demo" as const) : ("contact" as const),
    fields: {
      firstName: data.firstName,
      lastName: data.lastName,
      email: data.email,
      company: data.company,
      country: data.country,
      phone: data.phone,
      plan: data.plan,
      employees: data.employees,
      message,
      consent: true,
    },
    extra: demo ? { day: demo.day, slot: demo.slot } : {},
  };
}

async function turnstileConfig() {
  const [{ serverEnv }, { resolveTurnstileConfig }] = await Promise.all([
    import("@/server/env"),
    import("@/server/security/turnstile"),
  ]);
  return resolveTurnstileConfig({
    appEnv: serverEnv.appEnv,
    secretKey: serverEnv.turnstileSecretKey,
    siteKey: serverEnv.turnstileSiteKey,
  });
}

/** Public site key for the widget (null = the form cannot be sent in this environment). */
export const getContactFormConfig = createServerFn({ method: "GET" }).handler(async () => {
  const config = await turnstileConfig();
  return { turnstileSiteKey: config.status === "enabled" ? config.siteKey : null };
});

export const submitContactForm = createServerFn({ method: "POST" })
  .validator((d: ContactInput) => contactInput.parse(d))
  .handler(async ({ data }): Promise<ContactResult> => {
    // Honeypot: pretend it worked and store nothing.
    if (data.website.trim().length > 0) return { ok: true };

    const [{ serverEnv }, { createAdminClient }, { clientIp }, rateLimit, turnstile] =
      await Promise.all([
        import("@/server/env"),
        import("@/server/supabase"),
        import("@/server/request-ip"),
        import("@/server/security/rate-limit"),
        import("@/server/security/turnstile"),
      ]);

    const config = await turnstileConfig();
    if (config.status !== "enabled") return { ok: false, code: "captcha_unavailable" };

    const admin = createAdminClient();
    const ip = clientIp();
    let hashKey: string | undefined;
    try {
      hashKey = serverEnv.linkSigningSecret;
    } catch {
      hashKey = undefined;
    }
    const ipHash = await rateLimit.hashIp(ip, hashKey);

    try {
      const allowed = await rateLimit.consumeRateLimit(
        admin,
        "contact",
        ipHash,
        CONTACT_RATE_LIMITS,
      );
      if (!allowed) return { ok: false, code: "rate_limited" };
    } catch {
      console.error("contact.rate_limit_error");
      return { ok: false, code: "failed" };
    }

    const captcha = await turnstile.verifyTurnstile(data.turnstileToken, {
      secretKey: config.secretKey,
      remoteIp: ip,
    });
    if (!captcha.ok) return { ok: false, code: captcha.code };

    const payload = buildLeadPayload(data);
    const { data: leadId, error } = await admin.rpc("submit_public_lead", {
      p_form: payload.form,
      p_fields: payload.fields,
      p_extra: payload.extra,
      p_ip_hash: ipHash,
      p_notify_to: serverEnv.leadsNotifyEmail ?? null,
    });
    if (error || typeof leadId !== "string") {
      console.error(`contact.submit_error code=${error?.code ?? "no_id"}`);
      return { ok: false, code: "failed" };
    }

    // The notification stays queued for the cron (next minute): the RPC returns only the lead
    // id and the service role cannot read `email_outbox` to find the row for `sendSoon`.
    console.info(`contact.lead_created lead=${leadId}`);
    return { ok: true };
  });
