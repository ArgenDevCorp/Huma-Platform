/**
 * Outbox worker (design §5): every claimed row ends in exactly one `email_mark_*` call.
 * Order: render context → address / reserved / demo / allowlist → derived link → render →
 * transport → mark. Logs carry only the outbox id, kind and error code (no PII).
 */
import { acceptInviteLink } from "../invitations/tokens";
import { deriveLinkToken, hashLinkToken, type LinkPurpose } from "../links";
import { deriveSignatureOtp } from "../links/otp";
import type { AppEnv } from "../env";
import { renderContextSchema, type OutboxRow, type RenderContext } from "./context";
import { checkRecipient, isAllowlisted } from "./guards";
import type { OutboxQueue } from "./queue";
import { companyName, RenderError, renderEmail } from "./render";
import {
  INTERVIEW_EMAIL_KIND,
  preparedInterviewEmailSchema,
  renderInterviewEmail,
} from "./recruiting-interview-render";
import { safeReplyTo, senderFor, type Transport } from "./transport";

export type WorkerDeps = {
  queue: OutboxQueue;
  transport: Transport;
  appEnv: AppEnv;
  allowlist: readonly string[];
  /** Sending domain; the dev transport falls back to `mail.localhost`. */
  fromDomain?: string;
  appUrl: string;
  /** Lazily read LINK_SIGNING_SECRET (throws when missing). */
  linkSecret: () => string;
  /** Public logo URL for a B9 `logo_path`. */
  logoUrl?: (path: string) => string | null;
};

export type ProcessOutcome = "sent" | "failed" | "retry" | "suppressed";

const LINK_PURPOSES: readonly LinkPurpose[] = [
  "invitation",
  "preboarding",
  "survey",
  "signature",
  "buddy_kit",
  "portal_invite",
  "absence_action",
  "pulse",
];

/** URL that carries the derived token, per purpose. */
export function linkUrlFor(purpose: LinkPurpose, appUrl: string, token: string): string {
  if (purpose === "invitation") return acceptInviteLink(appUrl, token);
  if (purpose === "preboarding") {
    return new URL(`/preboarding/${encodeURIComponent(token)}`, appUrl).toString();
  }
  if (purpose === "survey") return new URL(`/s/${encodeURIComponent(token)}`, appUrl).toString();
  if (purpose === "signature") {
    return new URL(`/sign/${encodeURIComponent(token)}`, appUrl).toString();
  }
  // B13: buddy kit page (one link per assignment; the page lists the files).
  if (purpose === "buddy_kit") return new URL(`/k/${encodeURIComponent(token)}`, appUrl).toString();
  // B14: employee portal invitation (acceptance page under /auth: no-referrer).
  if (purpose === "portal_invite") {
    const url = new URL("/auth/accept-portal", appUrl);
    url.searchParams.set("token", token);
    return url.toString();
  }
  // B14 part B: approval page of an absence request (no session; no-referrer by TOKEN_PATH).
  if (purpose === "absence_action") {
    return new URL(`/r/${encodeURIComponent(token)}`, appUrl).toString();
  }
  if (purpose === "pulse") {
    return new URL(`/p/${encodeURIComponent(token)}`, appUrl).toString();
  }
  if (purpose === "recruiting_public_apply") {
    return new URL(`/careers/confirm/${encodeURIComponent(token)}`, appUrl).toString();
  }
  throw new Error("link_purpose_unsupported");
}

function log(event: string, row: OutboxRow, code?: string) {
  const extra = code ? ` code=${code}` : "";
  console.info(`email.${event} outbox=${row.id} kind=${row.kind}${extra}`);
}

async function fail(deps: WorkerDeps, row: OutboxRow, code: string, permanent: boolean) {
  log(permanent ? "failed" : "retry", row, code);
  await deps.queue.markFailed(row.id, code, permanent);
  return permanent ? ("failed" as const) : ("retry" as const);
}

/** Placeholder link of simulated mails: the real derived token is never stored. */
export const SANDBOX_LINK_PATH = "/enlace-simulado";
const SANDBOX_OTP = "000000";

/**
 * Link of the row as the real path sees it: `null` when the row has no link, an error code when
 * the link is gone (revoked, expired, used) or does not match the row. Shared by the real and the
 * simulated path so a sandboxed copy is only kept when the real mail would have gone out.
 */
function rowLink(
  row: OutboxRow,
  ctx: RenderContext,
): { ok: true; link: { purpose: LinkPurpose; nonce: string } | null } | { ok: false } {
  if (row.kind === "recruiting_apply_verification") {
    const link = ctx.link;
    return ctx.kind === row.kind && link?.purpose === "recruiting_public_apply"
      ? { ok: true, link: { purpose: link.purpose, nonce: link.nonce } }
      : { ok: false };
  }
  if (!row.link_id) return { ok: true, link: null };
  const link = ctx.link;
  const purpose = link?.purpose as LinkPurpose | undefined;
  if (!link || !purpose || !LINK_PURPOSES.includes(purpose) || purpose !== row.link_purpose) {
    return { ok: false };
  }
  return { ok: true, link: { purpose, nonce: link.nonce } };
}

async function simulate(
  deps: WorkerDeps,
  row: OutboxRow,
  ctx: RenderContext,
): Promise<ProcessOutcome> {
  // Same outcome as the real path: no copy of a mail that would never be sent, and the
  // placeholder link only where the real mail would carry one (the absence mails pick their
  // variant from it).
  const link = rowLink(row, ctx);
  if (!link.ok) return fail(deps, row, "link_invalid", true);
  if (row.kind === "signature_otp" && !ctx.otp) return fail(deps, row, "link_unavailable", true);
  let rendered;
  try {
    const logoUrl = ctx.org?.logoPath && deps.logoUrl ? deps.logoUrl(ctx.org.logoPath) : null;
    rendered =
      row.kind === INTERVIEW_EMAIL_KIND
        ? renderInterviewEmail(ctx.params.revision)
        : renderEmail(ctx, {
            appUrl: deps.appUrl,
            linkUrl: link.link ? new URL(SANDBOX_LINK_PATH, deps.appUrl).toString() : null,
            logoUrl,
            otpCode: row.kind === "signature_otp" ? SANDBOX_OTP : null,
          });
  } catch (err) {
    if (err instanceof RenderError && err.code === "nothing_pending") {
      log("suppressed", row, "nothing_pending");
      await deps.queue.markSuppressed(row.id, "suppressed", "nothing_pending");
      return "suppressed";
    }
    return fail(deps, row, err instanceof RenderError ? err.code : "render_error", true);
  }
  log("suppressed", row, "org_sandbox");
  await deps.queue.markSandboxed(row.id, rendered.subject, rendered.text);
  return "suppressed";
}

export async function processRow(deps: WorkerDeps, row: OutboxRow): Promise<ProcessOutcome> {
  let ctx: RenderContext;
  try {
    const parsed = renderContextSchema.safeParse(await deps.queue.renderContext(row.id));
    if (!parsed.success) return fail(deps, row, "context_invalid", true);
    ctx = parsed.data;
  } catch {
    return fail(deps, row, "context_error", false);
  }
  if (row.kind === INTERVIEW_EMAIL_KIND && ctx.params.superseded === true) {
    await deps.queue.markSuppressed(row.id, "suppressed", "interview_superseded");
    return "suppressed";
  }
  if (row.kind === "recruiting_apply_verification" && ctx.params.superseded === true) {
    await deps.queue.markSuppressed(row.id, "suppressed", "apply_link_unavailable");
    return "suppressed";
  }
  if (row.kind === "recruiting_rejection" && ctx.params.superseded === true) {
    await deps.queue.markSuppressed(row.id, "suppressed", "rejection_superseded");
    return "suppressed";
  }

  // Org mail sandbox (test companies): checked before the environment guards so the copy is
  // kept even for demo addresses. The org allowlist never widens delivery: allowlisted
  // recipients still go through checkRecipient below. A policy error retries (never sends).
  if (row.organization_id && row.to_address && row.to_address.includes("@")) {
    let policy;
    try {
      policy = await deps.queue.sandboxPolicy(row.id);
    } catch {
      return fail(deps, row, "sandbox_policy_error", false);
    }
    if (policy.enabled && !isAllowlisted(row.to_address, policy.allowlist)) {
      return simulate(deps, row, ctx);
    }
  }

  const verdict = checkRecipient(row.to_address, deps);
  if (!verdict.ok) {
    if (verdict.status === "failed") return fail(deps, row, verdict.code, true);
    log("suppressed", row, verdict.code);
    await deps.queue.markSuppressed(row.id, verdict.status, verdict.code);
    return "suppressed";
  }
  if (row.kind === INTERVIEW_EMAIL_KIND) {
    return sendInterviewRevision(deps, row, ctx, verdict.address);
  }

  let linkUrl: string | null = null;
  const checked = rowLink(row, ctx);
  if (!checked.ok) return fail(deps, row, "link_invalid", true);
  if (checked.link) {
    const { purpose, nonce } = checked.link;
    let secret: string;
    try {
      secret = deps.linkSecret();
    } catch {
      // Configuration problem: retry so the mail goes out once the secret is loaded.
      return fail(deps, row, "link_secret_missing", false);
    }
    try {
      const token = await deriveLinkToken(secret, purpose, nonce);
      if (
        purpose === "recruiting_public_apply" &&
        (await hashLinkToken(token)) !== ctx.params.tokenHash
      ) {
        return fail(deps, row, "link_invalid", true);
      }
      linkUrl = linkUrlFor(purpose, deps.appUrl, token);
    } catch {
      return fail(deps, row, "link_invalid", true);
    }
  }

  // B6: the signing code is derived here from the nonce of the live code (never stored).
  let otpCode: string | null = null;
  if (row.kind === "signature_otp") {
    if (!ctx.otp) return fail(deps, row, "link_unavailable", true);
    try {
      otpCode = await deriveSignatureOtp(deps.linkSecret(), ctx.otp.nonce);
    } catch {
      return fail(deps, row, "link_invalid", true);
    }
  }

  let rendered;
  try {
    const logoUrl = ctx.org?.logoPath && deps.logoUrl ? deps.logoUrl(ctx.org.logoPath) : null;
    rendered = renderEmail(ctx, {
      appUrl: deps.appUrl,
      linkUrl,
      logoUrl,
      otpCode,
    });
  } catch (err) {
    if (err instanceof RenderError && err.code === "nothing_pending") {
      log("suppressed", row, "nothing_pending");
      await deps.queue.markSuppressed(row.id, "suppressed", "nothing_pending");
      return "suppressed";
    }
    return fail(deps, row, err instanceof RenderError ? err.code : "render_error", true);
  }

  const result = await deps.transport.send({
    outboxId: row.id,
    kind: row.kind,
    from: senderFor(companyName(ctx), deps.fromDomain ?? "mail.localhost"),
    to: verdict.address,
    replyTo: safeReplyTo(ctx.org?.replyTo),
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    idempotencyKey: row.idempotency_key,
  });
  if (!result.ok) return fail(deps, row, result.code, result.permanent);
  await deps.queue.markSent(row.id, result.messageId);
  log("sent", row);
  return "sent";
}

async function sendInterviewRevision(
  deps: WorkerDeps,
  row: OutboxRow,
  ctx: RenderContext,
  to: string,
): Promise<ProcessOutcome> {
  let prepared;
  try {
    prepared = preparedInterviewEmailSchema.parse(
      ctx.params.prepared ?? renderInterviewEmail(ctx.params.revision),
    );
  } catch {
    return fail(deps, row, "context_invalid", true);
  }
  if (!ctx.params.prepared) {
    if (!deps.queue.storeInterviewPayload) return fail(deps, row, "context_error", false);
    try {
      const stored = await deps.queue.storeInterviewPayload(row.id, prepared);
      prepared = preparedInterviewEmailSchema.parse(stored);
    } catch {
      return fail(deps, row, "context_error", false);
    }
  }
  if (prepared.idempotencyKey !== row.idempotency_key) {
    return fail(deps, row, "context_invalid", true);
  }
  if (deps.transport.name === "resend" && prepared.from.address !== `no-reply@${deps.fromDomain}`) {
    return fail(deps, row, "interview_sender_mismatch", false);
  }
  const result = await deps.transport.send({
    ...prepared,
    outboxId: row.id,
    kind: row.kind,
    to,
  });
  if (!result.ok) return fail(deps, row, result.code, result.permanent);
  await deps.queue.markSent(row.id, result.messageId);
  log("sent", row);
  return "sent";
}

/** Same as processRow, but a database error while marking never escapes (lease expires). */
export async function processRowSafe(
  deps: WorkerDeps,
  row: OutboxRow,
): Promise<ProcessOutcome | "error"> {
  try {
    return await processRow(deps, row);
  } catch {
    console.error(`email.process_error outbox=${row.id} kind=${row.kind}`);
    return "error";
  }
}

export type DrainReport = { processed: number } & Partial<Record<ProcessOutcome | "error", number>>;

/** Claims batches until `maxEmails` processed, the time budget runs out or the queue is empty. */
export async function drainOutbox(
  deps: WorkerDeps,
  { maxEmails = 50, budgetMs = 20_000, batchSize = 10 } = {},
): Promise<DrainReport> {
  const started = Date.now();
  const report: DrainReport = { processed: 0 };
  while (report.processed < maxEmails && Date.now() - started < budgetMs) {
    const rows = await deps.queue.claimBatch(Math.min(batchSize, maxEmails - report.processed));
    if (rows.length === 0) break;
    for (const row of rows) {
      const outcome = await processRowSafe(deps, row);
      report[outcome] = (report[outcome] ?? 0) + 1;
      report.processed += 1;
    }
  }
  return report;
}
