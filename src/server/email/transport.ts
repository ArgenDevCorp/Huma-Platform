/**
 * Mail transports (design §0, §4, §5.5). Resend is used only when EMAIL_API_KEY and
 * EMAIL_FROM_DOMAIN are both set; otherwise the dev transport, which never delivers: it
 * drops the mail into the local Mailpit (MAILPIT_URL) or only logs ids, in every environment
 * (design §0: until the user loads the key, staging/production use it too; the history shows
 * the `dev-log-` / `mailpit-` message id).
 * No SDKs: plain `fetch`, so tests stub it.
 */
import type { AppEnv } from "../env";
import { headerSafe } from "./render";

export type OutgoingEmail = {
  /** outbox id, only for logs. */
  outboxId: string;
  kind: string;
  from: { name: string; address: string };
  to: string;
  replyTo?: string | null;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
};

export type SendResult =
  | { ok: true; messageId: string }
  | { ok: false; permanent: boolean; code: string };

export type Transport = {
  name: "resend" | "mailpit" | "log";
  send(mail: OutgoingEmail): Promise<SendResult>;
};

export const RESEND_ENDPOINT = "https://api.resend.com/emails";
export const SEND_TIMEOUT_MS = 10_000;

const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

/** Reply-To only when it is a single plain address. */
export function safeReplyTo(value: string | null | undefined): string | null {
  const v = value?.trim().toLowerCase();
  return v && v.length <= 254 && EMAIL.test(v) ? v : null;
}

/** `"<Company> vía HUMA" <no-reply@domain>`; the display name loses quotes, <>, \ and CR/LF. */
export function formatFrom(from: { name: string; address: string }): string {
  const name = headerSafe(from.name.replace(/["<>\\]/g, ""), 150);
  return name ? `"${name}" <${from.address}>` : from.address;
}

export function senderFor(company: string, domain: string): { name: string; address: string } {
  return { name: `${company} vía HUMA`, address: `no-reply@${domain}` };
}

function mailDomain(address: string): string {
  return address.slice(address.lastIndexOf("@") + 1).toLowerCase();
}

type FetchLike = typeof fetch;

async function timedFetch(fetchImpl: FetchLike, url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Resend `POST /emails` with the outbox idempotency key. */
export function resendTransport(apiKey: string, fetchImpl: FetchLike = fetch): Transport {
  return {
    name: "resend",
    async send(mail) {
      let res: Response;
      try {
        res = await timedFetch(fetchImpl, RESEND_ENDPOINT, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": mail.idempotencyKey.slice(0, 256),
          },
          body: JSON.stringify({
            from: formatFrom(mail.from),
            to: [mail.to],
            subject: mail.subject,
            html: mail.html,
            text: mail.text,
            ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
          }),
        });
      } catch (err) {
        const aborted = err instanceof Error && err.name === "AbortError";
        return {
          ok: false,
          permanent: false,
          code: aborted ? "provider_timeout" : "provider_network",
        };
      }
      if (res.ok) {
        const body = (await res.json().catch(() => null)) as { id?: unknown } | null;
        const id = typeof body?.id === "string" ? body.id.slice(0, 128) : null;
        return id
          ? { ok: true, messageId: id }
          : { ok: false, permanent: false, code: "provider_bad_response" };
      }
      // 429 and 5xx are retried; other 4xx (validation, unverified domain, bad key) are not.
      if (res.status === 429) return { ok: false, permanent: false, code: "provider_rate_limited" };
      if (res.status >= 500) return { ok: false, permanent: false, code: "provider_unavailable" };
      if (res.status === 409)
        return { ok: false, permanent: false, code: "provider_idempotency_conflict" };
      return { ok: false, permanent: true, code: `provider_rejected_${res.status}` };
    },
  };
}

/** Local Mailpit API (`POST /api/v1/send`); never leaves the machine. */
export function mailpitTransport(baseUrl: string, fetchImpl: FetchLike = fetch): Transport {
  return {
    name: "mailpit",
    async send(mail) {
      try {
        const res = await timedFetch(fetchImpl, `${baseUrl}/api/v1/send`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            From: { Email: mail.from.address, Name: headerSafe(mail.from.name, 150) },
            To: [{ Email: mail.to }],
            ...(mail.replyTo ? { ReplyTo: [{ Email: mail.replyTo }] } : {}),
            Subject: mail.subject,
            HTML: mail.html,
            Text: mail.text,
            Headers: { "X-Huma-Outbox": mail.outboxId, "Idempotency-Key": mail.idempotencyKey },
          }),
        });
        if (!res.ok) return { ok: false, permanent: false, code: "mailpit_error" };
        const body = (await res.json().catch(() => null)) as { ID?: unknown } | null;
        return {
          ok: true,
          messageId: `mailpit-${typeof body?.ID === "string" ? body.ID : mail.outboxId}`,
        };
      } catch {
        return { ok: false, permanent: false, code: "mailpit_unreachable" };
      }
    },
  };
}

/** Logs only ids (no PII): outbox id, kind and recipient domain. */
export function logTransport(): Transport {
  return {
    name: "log",
    async send(mail) {
      console.info(
        `email.dev.logged outbox=${mail.outboxId} kind=${mail.kind} to_domain=${mailDomain(mail.to)}`,
      );
      return { ok: true, messageId: `dev-log-${mail.outboxId}` };
    },
  };
}

export type TransportConfig = {
  appEnv: AppEnv;
  apiKey?: string;
  fromDomain?: string;
  mailpitUrl?: string;
};

/** Resend with key + domain; otherwise the dev transport (Mailpit only in local). */
export function selectTransport(cfg: TransportConfig, fetchImpl: FetchLike = fetch): Transport {
  if (cfg.apiKey && cfg.fromDomain) return resendTransport(cfg.apiKey, fetchImpl);
  return cfg.mailpitUrl && cfg.appEnv === "local"
    ? mailpitTransport(cfg.mailpitUrl, fetchImpl)
    : logTransport();
}
