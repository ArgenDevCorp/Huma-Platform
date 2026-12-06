/**
 * Links derived in the Worker for the payslip dispatch and reissue RPCs (decision 26; B4
 * decision 3: the database keeps nonce and hash, never the token). No `sendSoon`: the cron
 * drain sends the request mails within a minute.
 */
import { serverEnv } from "../env";
import { newDerivedLink } from "../links";
import type { PeopleContext } from "../people/context";
import { PayslipError, failPayslip } from "./errors";

/** Items dispatched in the "Send" request; the cron takes the rest (decision 26). */
export const DISPATCH_NOW = 40;

export type LinkFactory = () => Promise<{ nonce: string; tokenHash: string }>;

export function linkFactory(): LinkFactory {
  let secret: string;
  try {
    secret = serverEnv.linkSigningSecret;
  } catch {
    console.error("payslips.link_secret_missing");
    throw new PayslipError("link_secret_missing");
  }
  return () => newDerivedLink("signature", secret);
}

export async function itemLinks(itemIds: string[], newLink: LinkFactory) {
  const out = [];
  for (const itemId of itemIds) {
    const link = await newLink();
    out.push({ itemId, tokenNonce: link.nonce, tokenHash: link.tokenHash });
  }
  return out;
}

export async function recipientLinks(recipientIds: string[], newLink: LinkFactory) {
  const out = [];
  for (const recipientId of recipientIds) {
    const link = await newLink();
    out.push({ recipientId, tokenNonce: link.nonce, tokenHash: link.tokenHash });
  }
  return out;
}

export type DispatchResult = { dispatched: number; failed: number; skipped: number };

function toDispatchResult(data: unknown): DispatchResult {
  const d = (data ?? {}) as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" ? v : 0);
  return { dispatched: n(d.dispatched), failed: n(d.failed), skipped: n(d.skipped) };
}

/** Dispatches up to 40 ready items of a sending batch right away. */
export async function dispatchReadyNow(
  ctx: PeopleContext,
  batchId: string,
  newLink: LinkFactory,
  only?: string[],
): Promise<DispatchResult> {
  let query = ctx.db
    .from("payslip_batch_items")
    .select("id")
    .eq("organization_id", ctx.orgId)
    .eq("batch_id", batchId)
    .eq("status", "ready")
    .order("created_at")
    .limit(DISPATCH_NOW);
  if (only) query = query.in("id", only);
  const { data, error } = await query.returns<{ id: string }[]>();
  if (error) failPayslip(error, "payslip_batch_items");
  const ids = (data ?? []).map((r) => r.id);
  if (ids.length === 0) return { dispatched: 0, failed: 0, skipped: 0 };
  const res = await ctx.db.rpc("dispatch_payslip_items", {
    p_org: ctx.orgId,
    p_batch: batchId,
    p_links: await itemLinks(ids, newLink),
    p_ip: ctx.ip,
  });
  if (res.error) failPayslip(res.error, "dispatch_payslip_items");
  return toDispatchResult(res.data);
}
