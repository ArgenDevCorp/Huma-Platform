/**
 * Thin wrapper over the service-role RPCs of the outbox (design §2.6, migration of T1). Every
 * call the worker makes to the database goes through this interface, so the worker is unit
 * tested against a fake and only this file knows RPC names and parameters.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "../supabase";
import type { OutboxRow } from "./context";
import { INTERVIEW_EMAIL_KIND } from "./recruiting-interview-render";
import { isLeaderAlertContext, mergeLeaderAlertVars } from "./leader-alert-render";
import { isAbsenceRequestContext, mergeAbsenceRequestVars } from "./absence-request-render";
import {
  isOnboardingHrContext,
  isOnboardingTaskContext,
  mergeOnboardingTaskVars,
  isOnboardingPulseContext,
  mergeOnboardingHrVars,
  mergeOnboardingPulseVars,
} from "./onboarding-render";
import {
  isPayslipEscalationContext,
  mergePayslipEscalationVars,
} from "./payslip-escalation-render";

export type EventType =
  | "sent"
  | "delivered"
  | "delivery_delayed"
  | "bounced"
  | "complained"
  | "failed"
  | "other";

export type SandboxPolicy = { enabled: boolean; allowlist: string[] };

export type OutboxQueue = {
  claimBatch(limit: number, leaseSeconds?: number): Promise<OutboxRow[]>;
  claim(id: string, leaseSeconds?: number): Promise<OutboxRow | null>;
  renderContext(id: string): Promise<unknown>;
  storeInterviewPayload?(id: string, payload: object): Promise<unknown>;
  markSent(id: string, providerMessageId: string): Promise<void>;
  markFailed(id: string, code: string, permanent: boolean): Promise<void>;
  markSuppressed(
    id: string,
    status: "suppressed" | "suppressed_env",
    reason: string,
  ): Promise<void>;
  /** Org mail sandbox of the row's organization (enabled + delivery allowlist). */
  sandboxPolicy(id: string): Promise<SandboxPolicy>;
  /** Final mark of a sandboxed row (`suppressed` / `org_sandbox`) with its rendered copy. */
  markSandboxed(id: string, subject: string, text: string): Promise<void>;
  recordEvent(input: {
    providerEventId: string;
    providerMessageId: string | null;
    type: EventType;
    payload: Record<string, unknown>;
    occurredAt: string;
    hardBounce: boolean;
  }): Promise<boolean>;
  purge(now?: Date): Promise<unknown>;
};

export class QueueError extends Error {
  constructor(
    public rpc: string,
    public dbCode: string | undefined,
  ) {
    super(`email_rpc_failed:${rpc}`);
  }
}

export function supabaseQueue(db: SupabaseClient = createAdminClient()): OutboxQueue {
  async function call<T>(rpc: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await db.rpc(rpc, args);
    if (error) throw new QueueError(rpc, error.code);
    return data as T;
  }
  return {
    async claimBatch(limit, leaseSeconds = 120) {
      const rows = await call<OutboxRow[] | null>("email_claim_batch", {
        p_limit: limit,
        p_lease_seconds: leaseSeconds,
      });
      return rows ?? [];
    },
    async claim(id, leaseSeconds = 60) {
      const rows = await call<OutboxRow[] | null>("email_claim", {
        p_id: id,
        p_lease_seconds: leaseSeconds,
      });
      return rows?.[0] ?? null;
    },
    async renderContext(id) {
      const base = await call<unknown>("email_render_context", { p_id: id });
      if (
        base &&
        typeof base === "object" &&
        "kind" in base &&
        base.kind === "recruiting_apply_verification"
      ) {
        return call<unknown>("email_recruiting_apply_verification_context", { p_id: id });
      }
      // Rejection mail: suppressed when the application is gone, reopened or rejected again.
      if (
        base &&
        typeof base === "object" &&
        "kind" in base &&
        base.kind === "recruiting_rejection"
      ) {
        return call<unknown>("email_recruiting_rejection_context", { p_id: id });
      }
      if (
        base &&
        typeof base === "object" &&
        "kind" in base &&
        base.kind === INTERVIEW_EMAIL_KIND
      ) {
        return call<unknown>("email_recruiting_interview_context", {
          p_id: id,
        });
      }
      // B16: template mails add live blocks, razon_social/cuit_empresa and (template_test) the
      // live template, from a separate RPC so email_render_context is not redefined.
      const ctx = isTemplateContext(base)
        ? mergeTemplateExtras(
            base,
            await call<unknown>("email_template_render_extras", { p_id: id }),
          )
        : base;
      // B15: escalation names are read at render time (same pattern as leader alerts).
      if (isPayslipEscalationContext(ctx)) {
        return mergePayslipEscalationVars(
          ctx,
          await call<unknown>("payslip_escalation_render_vars", { p_id: id }),
        );
      }
      // B14 part B: absence request mails read names, dates and the decision at render time.
      if (isAbsenceRequestContext(ctx)) {
        return mergeAbsenceRequestVars(
          ctx,
          await call<unknown>("absence_request_render_vars", {
            p_outbox_id: id,
          }),
        );
      }
      // B20: pulse link and params, and HR mail names/counts (separate RPCs, never answers).
      if (isOnboardingPulseContext(ctx)) {
        return mergeOnboardingPulseVars(
          ctx,
          await call<unknown>("onboarding_pulse_mail_context", { p_id: id }),
        );
      }
      if (isOnboardingTaskContext(ctx)) {
        return mergeOnboardingTaskVars(
          ctx,
          await call<unknown>("onboarding_task_mail_context", { p_id: id }),
        );
      }
      if (isOnboardingHrContext(ctx)) {
        return mergeOnboardingHrVars(
          ctx,
          await call<unknown>("onboarding_hr_mail_context", { p_id: id }),
        );
      }
      // B13 part C: leader alerts add the collaborator's variables (separate RPC so the shared
      // email_render_context is not redefined).
      if (!isLeaderAlertContext(ctx)) return ctx;
      return mergeLeaderAlertVars(
        ctx,
        await call<unknown>("leader_alert_render_vars", { p_id: id }),
      );
    },
    async storeInterviewPayload(id, payload) {
      return call<unknown>("email_store_recruiting_interview_payload", {
        p_id: id,
        p_payload: payload,
      });
    },
    async markSent(id, providerMessageId) {
      await call("email_mark_sent", {
        p_id: id,
        p_provider_message_id: providerMessageId,
      });
    },
    async markFailed(id, code, permanent) {
      await call("email_mark_failed", {
        p_id: id,
        p_error_code: code,
        p_permanent: permanent,
      });
    },
    async markSuppressed(id, status, reason) {
      await call("email_mark_suppressed", {
        p_id: id,
        p_status: status,
        p_reason: reason,
      });
    },
    async sandboxPolicy(id) {
      const data = await call<{
        enabled?: unknown;
        allowlist?: unknown;
      } | null>("email_sandbox_policy", { p_id: id });
      return {
        enabled: data?.enabled === true,
        allowlist: Array.isArray(data?.allowlist)
          ? data.allowlist.filter((x): x is string => typeof x === "string")
          : [],
      };
    },
    async markSandboxed(id, subject, text) {
      await call("email_mark_sandboxed", {
        p_id: id,
        p_subject: subject,
        p_text: text,
      });
    },
    async recordEvent(e) {
      const inserted = await call<boolean | null>("email_record_event", {
        p_provider_event_id: e.providerEventId,
        p_provider_message_id: e.providerMessageId,
        p_type: e.type,
        p_payload: e.payload,
        p_occurred_at: e.occurredAt,
        p_hard_bounce: e.hardBounce,
      });
      return inserted === true;
    },
    purge: (now = new Date()) => call("email_purge", { p_now: now.toISOString() }),
  };
}

const TEMPLATE_KINDS = new Set(["template", "automation", "template_test"]);

function asObj(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

export function isTemplateContext(ctx: unknown): ctx is Record<string, unknown> {
  const o = asObj(ctx);
  return o !== null && typeof o.kind === "string" && TEMPLATE_KINDS.has(o.kind);
}

/** Merges `email_template_render_extras` into the render context (context values win). */
export function mergeTemplateExtras(
  ctx: Record<string, unknown>,
  extras: unknown,
): Record<string, unknown> {
  const e = asObj(extras) ?? {};
  return {
    ...ctx,
    variables: {
      ...(asObj(e.variables) ?? {}),
      ...(asObj(ctx.variables) ?? {}),
    },
    blocks: asObj(e.blocks) ?? {},
    template: ctx.template ?? asObj(e.template) ?? null,
  };
}
