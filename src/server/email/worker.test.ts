import { describe, expect, it, vi } from "vitest";
import { deriveLinkToken, hashLinkToken } from "../links";
import type { OutboxRow } from "./context";
import type { OutboxQueue } from "./queue";
import type { Transport } from "./transport";
import { drainOutbox, linkUrlFor, processRow, type WorkerDeps } from "./worker";

const SECRET = "huma-test-link-signing-secret-0123456789";
const NONCE = "AAECAwQFBgcICQoLDA0ODw";

const row = (over: Partial<OutboxRow> = {}): OutboxRow => ({
  id: "o1",
  organization_id: "org",
  kind: "invitation",
  to_address: "ana@sekai.com.ar",
  link_table: "invitations",
  link_id: "inv1",
  link_purpose: "invitation",
  attempts: 1,
  idempotency_key: "invitation:inv1:1",
  ...over,
});

const inviteCtx = {
  kind: "invitation",
  org: { displayName: "Acme", replyTo: "rrhh@acme.com" },
  recipient: { firstName: "Ana" },
  link: {
    purpose: "invitation",
    nonce: NONCE,
    expiresAt: "2026-12-12T00:00:00Z",
  },
};

function fakeQueue(
  context: unknown = inviteCtx,
  batches: OutboxRow[][] = [],
  sandbox: { enabled: boolean; allowlist: string[] } = {
    enabled: false,
    allowlist: [],
  },
) {
  const q = {
    claimBatch: vi.fn(async () => batches.shift() ?? []),
    claim: vi.fn(async () => null),
    renderContext: vi.fn(async () => context),
    markSent: vi.fn(async () => undefined),
    markFailed: vi.fn(async () => undefined),
    markSuppressed: vi.fn(async () => undefined),
    sandboxPolicy: vi.fn(async () => sandbox),
    markSandboxed: vi.fn(async (_id: string, _subject: string, _text: string) => undefined),
    recordEvent: vi.fn(async () => true),
    purge: vi.fn(async () => ({})),
  };
  return q satisfies OutboxQueue;
}

function deps(
  queue: OutboxQueue,
  transport?: Transport,
  over: Partial<WorkerDeps> = {},
): WorkerDeps {
  return {
    queue,
    transport: transport ?? {
      name: "log",
      send: vi.fn(async () => ({ ok: true as const, messageId: "m1" })),
    },
    appEnv: "staging",
    allowlist: ["*@sekai.com.ar"],
    fromDomain: "mail.sekai.com.ar",
    appUrl: "https://huma-staging.sekai.com.ar",
    linkSecret: () => SECRET,
    ...over,
  };
}

describe("linkUrlFor", () => {
  it("builds the portal invitation URL under /auth (B14)", () => {
    expect(linkUrlFor("portal_invite", "https://app.test", "tok_-1")).toBe(
      "https://app.test/auth/accept-portal?token=tok_-1",
    );
  });
});

describe("processRow", () => {
  const applyRow = row({
    kind: "recruiting_apply_verification",
    link_id: null,
    link_table: null,
    link_purpose: null,
    idempotency_key: "recruiting.apply:application-capture-id:1",
  });

  it("derives a portal verification URL from the nonce and hash", async () => {
    const token = await deriveLinkToken(SECRET, "recruiting_public_apply", NONCE);
    const ctx = {
      kind: "recruiting_apply_verification",
      recipient: { locale: "es" },
      params: { tokenHash: await hashLinkToken(token) },
      link: {
        purpose: "recruiting_public_apply",
        nonce: NONCE,
        expiresAt: "2030-01-12T00:00:00Z",
      },
    };
    const q = fakeQueue(ctx);
    const send = vi.fn<Transport["send"]>().mockResolvedValue({ ok: true, messageId: "m_apply" });
    expect(await processRow(deps(q, { name: "resend", send }), applyRow)).toBe("sent");
    expect(send.mock.calls[0][0].html).toContain(`/careers/confirm/${token}`);
    expect(send.mock.calls[0][0].html).not.toContain(NONCE);
    expect(q.markSent).toHaveBeenCalledWith("o1", "m_apply");
  });

  it("suppresses rotated verification links and blocks mismatched hashes", async () => {
    const send = vi.fn<Transport["send"]>();
    const superseded = fakeQueue({
      kind: "recruiting_apply_verification",
      params: { superseded: true },
    });
    expect(await processRow(deps(superseded, { name: "resend", send }), applyRow)).toBe(
      "suppressed",
    );
    expect(superseded.markSuppressed).toHaveBeenCalledWith(
      "o1",
      "suppressed",
      "apply_link_unavailable",
    );

    const mismatch = fakeQueue({
      kind: "recruiting_apply_verification",
      params: { tokenHash: "a".repeat(64) },
      link: { purpose: "recruiting_public_apply", nonce: NONCE },
    });
    expect(await processRow(deps(mismatch, { name: "resend", send }), applyRow)).toBe("failed");
    expect(mismatch.markFailed).toHaveBeenCalledWith("o1", "link_invalid", true);
    expect(send).not.toHaveBeenCalled();
  });

  it("keeps the verification token out of a sandbox copy", async () => {
    const token = await deriveLinkToken(SECRET, "recruiting_public_apply", NONCE);
    const q = fakeQueue(
      {
        kind: "recruiting_apply_verification",
        params: { tokenHash: await hashLinkToken(token) },
        link: { purpose: "recruiting_public_apply", nonce: NONCE },
      },
      [],
      { enabled: true, allowlist: [] },
    );
    const send = vi.fn<Transport["send"]>();
    expect(await processRow(deps(q, { name: "resend", send }), applyRow)).toBe("suppressed");
    const [, , text] = q.markSandboxed.mock.calls[0];
    expect(text).toContain("/enlace-simulado");
    expect(text).not.toContain(token);
    expect(send).not.toHaveBeenCalled();
  });

  const interviewId = "10000000-0000-4000-8000-000000000001";
  const interviewRow = row({
    kind: "recruiting_interview",
    link_id: null,
    link_table: null,
    link_purpose: null,
    idempotency_key: `recruiting.interview:${interviewId}:1:candidate`,
  });
  const interviewRevision = {
    id: interviewId,
    startsAt: "2030-01-10T09:00:00-03:00",
    durationMinutes: 45,
    cancelledAt: null,
    version: 1,
    revisionAt: "2030-01-09T12:00:00Z",
    locale: "es",
    organizerEmail: "no-reply@mail.sekai.com.ar",
    recipientEmail: "ana@sekai.com.ar",
  };

  it("persists the interview message before transport and retries it with identical payload", async () => {
    const ctx = {
      kind: "recruiting_interview",
      params: { revision: interviewRevision, prepared: null as unknown },
    };
    const q = {
      ...fakeQueue(ctx),
      storeInterviewPayload: vi.fn(async (_id: string, prepared: object) => {
        ctx.params.prepared = prepared;
        return prepared;
      }),
    };
    const send = vi
      .fn<Transport["send"]>()
      .mockResolvedValueOnce({
        ok: false,
        permanent: false,
        code: "provider_timeout",
      })
      .mockResolvedValueOnce({ ok: true, messageId: "re_interview" });
    const worker = deps(q, { name: "resend", send });
    expect(await processRow(worker, interviewRow)).toBe("retry");
    expect(await processRow(worker, interviewRow)).toBe("sent");
    expect(q.storeInterviewPayload).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toEqual(send.mock.calls[1][0]);
    expect(send.mock.calls[0][0].calendarAttachment?.content).toContain("METHOD:REQUEST");
    expect(q.markSent).toHaveBeenCalledWith("o1", "re_interview");
  });

  it("suppresses a rejection mail whose application was reopened or deleted", async () => {
    const q = fakeQueue({ kind: "recruiting_rejection", params: { superseded: true } });
    const send = vi.fn<Transport["send"]>();
    const rejectionRow = row({
      kind: "recruiting_rejection",
      link_id: null,
      link_table: null,
      link_purpose: null,
      idempotency_key: "recruiting.rejection:application-id:2",
    });
    expect(await processRow(deps(q, { name: "resend", send }), rejectionRow)).toBe("suppressed");
    expect(q.markSuppressed).toHaveBeenCalledWith("o1", "suppressed", "rejection_superseded");
    expect(send).not.toHaveBeenCalled();
  });

  it("suppresses an obsolete interview revision before transport", async () => {
    const q = fakeQueue({
      kind: "recruiting_interview",
      params: { superseded: true },
    });
    const send = vi.fn<Transport["send"]>();
    expect(await processRow(deps(q, { name: "resend", send }), interviewRow)).toBe("suppressed");
    expect(q.markSuppressed).toHaveBeenCalledWith("o1", "suppressed", "interview_superseded");
    expect(send).not.toHaveBeenCalled();
  });

  it("retains a sandbox copy without transporting an interview", async () => {
    const q = fakeQueue(
      { kind: "recruiting_interview", params: { revision: interviewRevision } },
      [],
      { enabled: true, allowlist: [] },
    );
    const send = vi.fn<Transport["send"]>();
    expect(await processRow(deps(q, { name: "resend", send }), interviewRow)).toBe("suppressed");
    expect(q.markSandboxed).toHaveBeenCalledWith(
      "o1",
      "Invitación a una entrevista",
      expect.any(String),
    );
    expect(send).not.toHaveBeenCalled();
  });

  it("derives the link, renders and marks sent", async () => {
    const q = fakeQueue();
    const send = vi.fn(async () => ({ ok: true as const, messageId: "re_1" }));
    expect(await processRow(deps(q, { name: "resend", send }), row())).toBe("sent");
    expect(q.markSent).toHaveBeenCalledWith("o1", "re_1");
    const mail = (send.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    const token = await deriveLinkToken(SECRET, "invitation", NONCE);
    expect(mail.html).toContain(`/auth/accept-invite?token=${token}`);
    expect(mail).toMatchObject({
      to: "ana@sekai.com.ar",
      replyTo: "rrhh@acme.com",
      idempotencyKey: "invitation:inv1:1",
      from: { name: "Acme vía HUMA", address: "no-reply@mail.sekai.com.ar" },
    });
  });

  it("suppresses outside the allowlist, demo and reserved addresses", async () => {
    for (const [to, code] of [
      ["x@real.io", "not_allowlisted"],
      ["x@huma.com", "demo_address"],
      ["x@foo.test", "reserved_domain"],
    ]) {
      const q = fakeQueue();
      expect(await processRow(deps(q), row({ to_address: to }))).toBe("suppressed");
      expect(q.markSuppressed).toHaveBeenCalledWith("o1", "suppressed_env", code);
    }
  });

  it("fails permanently without address or with an invalid link", async () => {
    let q = fakeQueue();
    expect(await processRow(deps(q), row({ to_address: null }))).toBe("failed");
    expect(q.markFailed).toHaveBeenCalledWith("o1", "no_address", true);
    q = fakeQueue({ ...inviteCtx, link: null });
    expect(await processRow(deps(q), row())).toBe("failed");
    expect(q.markFailed).toHaveBeenCalledWith("o1", "link_invalid", true);
    q = fakeQueue({
      ...inviteCtx,
      link: { ...inviteCtx.link, purpose: "preboarding" },
    });
    expect(await processRow(deps(q), row())).toBe("failed");
  });

  it("retries when the link secret is missing or the transport is down", async () => {
    let q = fakeQueue();
    const noSecret = () => {
      throw new Error("Missing environment variable LINK_SIGNING_SECRET");
    };
    expect(await processRow(deps(q, undefined, { linkSecret: noSecret }), row())).toBe("retry");
    expect(q.markFailed).toHaveBeenCalledWith("o1", "link_secret_missing", false);
    q = fakeQueue();
    const down = vi.fn(async () => ({
      ok: false as const,
      permanent: false,
      code: "provider_unavailable",
    }));
    expect(await processRow(deps(q, { name: "resend", send: down }), row())).toBe("retry");
    expect(q.markFailed).toHaveBeenCalledWith("o1", "provider_unavailable", false);
  });

  it("sends template mails without a link", async () => {
    const q = fakeQueue({
      kind: "template",
      template: { subject: "Hola {{nombre}}", body: "b" },
      variables: { nombre: "Ana" },
    });
    expect(
      await processRow(
        deps(q),
        row({
          kind: "template",
          link_id: null,
          link_table: null,
          link_purpose: null,
        }),
      ),
    ).toBe("sent");
  });
});

describe("org mail sandbox", () => {
  const sandbox = {
    enabled: true,
    allowlist: ["*@staging-mail.sekai.com.ar", "owner@real.io"],
  };

  it("simulates non-allowlisted mails: no transport, rendered copy without the token", async () => {
    const q = fakeQueue(inviteCtx, [], sandbox);
    const send = vi.fn(async () => ({ ok: true as const, messageId: "re_1" }));
    expect(await processRow(deps(q, { name: "resend", send }), row())).toBe("suppressed");
    expect(send).not.toHaveBeenCalled();
    expect(q.markSent).not.toHaveBeenCalled();
    expect(q.markSandboxed).toHaveBeenCalledTimes(1);
    const [id, subject, text] = q.markSandboxed.mock.calls[0];
    expect(id).toBe("o1");
    expect(subject.length).toBeGreaterThan(0);
    const token = await deriveLinkToken(SECRET, "invitation", NONCE);
    expect(text).not.toContain(token);
    expect(text).toContain("/enlace-simulado");
  });

  it("keeps a copy even for demo addresses (sandbox wins over the env guard)", async () => {
    const q = fakeQueue(inviteCtx, [], sandbox);
    expect(await processRow(deps(q), row({ to_address: "x@huma.com" }))).toBe("suppressed");
    expect(q.markSandboxed).toHaveBeenCalled();
    expect(q.markSuppressed).not.toHaveBeenCalled();
  });

  it("masks the signing code", async () => {
    const q = fakeQueue(
      {
        kind: "signature_otp",
        org: { displayName: "Acme" },
        otp: { nonce: NONCE },
      },
      [],
      sandbox,
    );
    const r = row({
      kind: "signature_otp",
      link_id: null,
      link_table: null,
      link_purpose: null,
    });
    expect(await processRow(deps(q), r)).toBe("suppressed");
    const text = q.markSandboxed.mock.calls[0][2];
    expect(text).toContain("000000");
  });

  it("delivers allowlisted recipients, still subject to the env guards", async () => {
    let q = fakeQueue(inviteCtx, [], sandbox);
    const d = deps(q, undefined, {
      allowlist: ["*@staging-mail.sekai.com.ar"],
    });
    expect(await processRow(d, row({ to_address: "a@staging-mail.sekai.com.ar" }))).toBe("sent");
    expect(q.markSandboxed).not.toHaveBeenCalled();
    q = fakeQueue(inviteCtx, [], sandbox);
    // owner@real.io is in the org allowlist but not in the environment one: env guard wins.
    expect(await processRow(deps(q), row({ to_address: "owner@real.io" }))).toBe("suppressed");
    expect(q.markSuppressed).toHaveBeenCalledWith("o1", "suppressed_env", "not_allowlisted");
  });

  // B15: every payslip mail is an outbox row, so a sandboxed company (e.g. "HUMA Test") never
  // reaches the provider with payslip requests, reminders or escalations.
  it("simulates payslip requests and reminders without calling the provider", async () => {
    for (const kind of ["signature_request", "signature_reminder"]) {
      const q = fakeQueue(
        {
          kind,
          params: { payslip: true, documentName: "Recibo Nov" },
          org: { displayName: "Acme", locale: "es" },
          link: {
            purpose: "signature",
            nonce: NONCE,
            expiresAt: "2026-12-12T00:00:00Z",
          },
        },
        [],
        sandbox,
      );
      const send = vi.fn(async () => ({
        ok: true as const,
        messageId: "re_1",
      }));
      const r = row({
        kind,
        link_table: "signature_links",
        link_id: "l1",
        link_purpose: "signature",
      });
      expect(await processRow(deps(q, { name: "resend", send }), r)).toBe("suppressed");
      expect(send).not.toHaveBeenCalled();
      expect(q.markSandboxed).toHaveBeenCalledTimes(1);
      const token = await deriveLinkToken(SECRET, "signature", NONCE);
      expect(q.markSandboxed.mock.calls[0][2]).not.toContain(token);
    }
  });

  it("simulates payslip escalations, and suppresses them when nothing is pending", async () => {
    const ctx = {
      kind: "payslip_escalation",
      params: {
        batchId: "b",
        managerEmployeeId: "m",
        names: ["Eva Uno"],
        documentName: "Recibo",
      },
      org: { displayName: "Acme", locale: "es" },
      recipient: { firstName: "Marta" },
    };
    const r = row({
      kind: "payslip_escalation",
      link_table: null,
      link_id: null,
      link_purpose: null,
    });
    let q = fakeQueue(ctx, [], sandbox);
    const send = vi.fn(async () => ({ ok: true as const, messageId: "re_1" }));
    expect(await processRow(deps(q, { name: "resend", send }), r)).toBe("suppressed");
    expect(q.markSandboxed).toHaveBeenCalledTimes(1);
    q = fakeQueue({ ...ctx, params: { ...ctx.params, names: [] } }, [], sandbox);
    expect(await processRow(deps(q, { name: "resend", send }), r)).toBe("suppressed");
    expect(q.markSandboxed).not.toHaveBeenCalled();
    expect(q.markSuppressed).toHaveBeenCalledWith("o1", "suppressed", "nothing_pending");
    expect(send).not.toHaveBeenCalled();
  });

  // MAIL security fix: the copy mirrors the real outcome (no copy of a mail that would fail).
  it("fails like the real path when the link is gone or the code is not live", async () => {
    let q = fakeQueue({ ...inviteCtx, link: null }, [], sandbox);
    expect(await processRow(deps(q), row())).toBe("failed");
    expect(q.markFailed).toHaveBeenCalledWith("o1", "link_invalid", true);
    expect(q.markSandboxed).not.toHaveBeenCalled();
    q = fakeQueue(
      { ...inviteCtx, link: { ...inviteCtx.link, purpose: "preboarding" } },
      [],
      sandbox,
    );
    expect(await processRow(deps(q), row())).toBe("failed");
    expect(q.markSandboxed).not.toHaveBeenCalled();
    q = fakeQueue({ kind: "signature_otp", org: { displayName: "Acme" }, otp: null }, [], sandbox);
    const r = row({
      kind: "signature_otp",
      link_id: null,
      link_table: null,
      link_purpose: null,
    });
    expect(await processRow(deps(q), r)).toBe("failed");
    expect(q.markFailed).toHaveBeenCalledWith("o1", "link_unavailable", true);
    expect(q.markSandboxed).not.toHaveBeenCalled();
  });

  it("renders the no-link variant when the row carries no link", async () => {
    const params = {
      requesterName: "Eva Uno",
      requestKind: "request",
      typeName: "Vacaciones",
      startOn: "2027-03-01",
      endOn: "2027-03-07",
      halfDay: "none",
    };
    const ctx = {
      kind: "absence_request_pending",
      params,
      org: { displayName: "Acme" },
    };
    const base = {
      kind: "absence_request_pending",
      link_table: null,
      link_id: null,
      link_purpose: null,
    };
    let q = fakeQueue(ctx, [], sandbox);
    expect(await processRow(deps(q), row(base))).toBe("suppressed");
    let text = q.markSandboxed.mock.calls[0][2];
    expect(text).not.toContain("/enlace-simulado");
    expect(text).toContain("/portal/team");
    q = fakeQueue(
      {
        ...ctx,
        link: {
          purpose: "absence_action",
          nonce: NONCE,
          expiresAt: "2027-03-01T00:00:00Z",
        },
      },
      [],
      sandbox,
    );
    const linked = {
      ...base,
      link_table: "absence_action_links",
      link_id: "l1",
      link_purpose: "absence_action",
    };
    expect(await processRow(deps(q), row(linked))).toBe("suppressed");
    text = q.markSandboxed.mock.calls[0][2];
    expect(text).toContain("/enlace-simulado");
  });

  it("retries (never sends) when the policy cannot be read", async () => {
    const q = fakeQueue();
    q.sandboxPolicy.mockRejectedValueOnce(new Error("db down"));
    const send = vi.fn(async () => ({ ok: true as const, messageId: "re_1" }));
    expect(await processRow(deps(q, { name: "resend", send }), row())).toBe("retry");
    expect(send).not.toHaveBeenCalled();
    expect(q.markFailed).toHaveBeenCalledWith("o1", "sandbox_policy_error", false);
  });
});

describe("drainOutbox", () => {
  it("drains batches until empty and survives marking errors", async () => {
    const q = fakeQueue(inviteCtx, [[row({ id: "a" }), row({ id: "b" })], [row({ id: "c" })]]);
    q.markSent.mockImplementationOnce(async () => {
      throw new Error("db down");
    });
    const report = await drainOutbox(deps(q));
    expect(report).toEqual({ processed: 3, error: 1, sent: 2 });
    expect(q.claimBatch).toHaveBeenCalledTimes(3);
  });

  it("stops at maxEmails", async () => {
    const q = fakeQueue(inviteCtx, [[row({ id: "a" })], [row({ id: "b" })], [row({ id: "c" })]]);
    const report = await drainOutbox(deps(q), { maxEmails: 2, batchSize: 1 });
    expect(report.processed).toBe(2);
  });
});
