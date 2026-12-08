import { describe, expect, it, vi } from "vitest";
import { consentText } from "@/lib/signatures/consent";
import { buildEvidencePdf, evidenceContextSchema, winAnsiSafe, wrapText } from "./evidence-pdf";
import { deriveLinkToken } from "../links";
import { signDocument, type PublicDeps } from "./public";

const SHA = "c".repeat(64);
const NONCE = "S".repeat(22);
// Derived like a real link, so the stored-nonce check (link_token_nonce) passes.
const TOKEN = await deriveLinkToken("s", "signature", NONCE);
const nonceLookup = { found: true, nonce: NONCE };
const UUID = "11111111-1111-4111-8111-111111111111";

describe("winAnsiSafe / wrapText", () => {
  it("replaces control chars and non-WinAnsi characters", () => {
    expect(winAnsiSafe("a\u0000b\nc")).toBe("a b c");
    expect(winAnsiSafe("Ñandú €")).toBe("Ñandú €");
    expect(winAnsiSafe("ok 😀 ✓")).toBe("ok ? ?");
  });
  it("cuts long words by width", () => {
    const font = { widthOfTextAtSize: (s: string) => s.length };
    const lines = wrapText("short " + "x".repeat(25), font, 1, 10);
    expect(lines.every((l) => l.length <= 10)).toBe(true);
    expect(lines.join("")).toContain("short");
  });
});

const ctx = evidenceContextSchema.parse({
  status: "ok",
  recipientId: UUID,
  organizationId: UUID,
  employeeId: UUID,
  evidenceFileId: null,
  org: {
    name: "Acme",
    displayName: "Acme 🚀",
    legalName: null,
    taxId: null,
    timezone: "America/Argentina/Buenos_Aires",
    locale: "es",
  },
  document: {
    name: "Doc\u0007 ✓",
    category: "policies",
    sizeBytes: 2048,
    sentAt: "2026-12-01T10:00:00Z",
    sha256: SHA,
  },
  signer: {
    signedName: "Ana 😀",
    registeredName: "Ana Pérez",
    fileNumber: 7,
    email: "ana@example.com",
  },
  signature: {
    signedAt: "2026-12-02T10:00:00Z",
    ip: "203.0.113.1",
    userAgent: "UA\r\nX".repeat(50),
  },
  consent: { text: "Declaro…", version: "2026-12-v1", locale: "es", textSha256: SHA },
  events: [{ type: "signed", occurredAt: "2026-12-02T10:00:00Z", ip: null }],
});

describe("buildEvidencePdf", () => {
  it("builds a PDF with hostile strings and no JavaScript", async () => {
    const bytes = await buildEvidencePdf(ctx, { generatedAt: new Date("2026-12-03T00:00:00Z") });
    const head = new TextDecoder("latin1").decode(bytes.slice(0, 5));
    expect(head).toBe("%PDF-");
    const body = new TextDecoder("latin1").decode(bytes);
    expect(body).not.toContain("/JavaScript");
  });
});

describe("signDocument", () => {
  const resolveData = {
    status: "pending",
    org: { displayName: "Acme", locale: "es" },
    document: { name: "Doc", sha256: SHA },
    signer: {},
    otp: { verified: true },
  };
  const deps = (signStatus: Record<string, unknown>) => {
    const rpc = vi.fn(async (fn: string) => ({
      data:
        fn === "link_token_nonce"
          ? nonceLookup
          : fn === "signature_resolve"
            ? resolveData
            : signStatus,
      error: null,
    }));
    const afterSign = vi.fn(async () => {});
    const d: PublicDeps = {
      rpc,
      logoUrl: () => null,
      sign: async () => ({ url: "u" }),
      linkSecret: () => "s",
      sendSoon: async () => {},
      afterSign,
    };
    return { d, rpc, afterSign };
  };
  const text = consentText("es", { orgName: "Acme", documentName: "Doc", sha256: SHA });
  const input = {
    token: TOKEN,
    documentSha256: SHA,
    signedName: "Ana",
    consentLocale: "es" as const,
  };
  const client = { ip: null, userAgent: null };

  it("rejects a consent text that differs from the rebuilt one", async () => {
    const { d, rpc } = deps({});
    const r = await signDocument({ ...input, consentText: text + " extra" }, client, d);
    expect(r).toEqual({ status: "consent_mismatch" });
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(["link_token_nonce", "signature_resolve"]);
  });

  it("signs and schedules the constancia", async () => {
    const { d, afterSign } = deps({
      status: "signed",
      recipientId: UUID,
      signedAt: "2026-12-02T10:00:00Z",
    });
    const r = await signDocument({ ...input, consentText: text }, client, d);
    expect(r).toEqual({ status: "done", signedAt: "2026-12-02T10:00:00Z" });
    expect(afterSign).toHaveBeenCalledWith(UUID);
  });

  it("answers invalid for malformed tokens without calling the database", async () => {
    const { d, rpc } = deps({});
    expect(await signDocument({ ...input, token: "bad", consentText: text }, client, d)).toEqual({
      status: "invalid",
    });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("payslips (B15 T9)", () => {
  const payslipResolve = {
    status: "pending",
    org: { displayName: "Acme", locale: "es" },
    document: { name: "Recibo", sha256: SHA, kind: "payslip" },
    signer: {},
    otp: { verified: true },
  };
  const deps = () => {
    const rpc = vi.fn(async (fn: string) => ({
      data:
        fn === "link_token_nonce"
          ? nonceLookup
          : fn === "signature_resolve"
            ? payslipResolve
            : { status: "signed", recipientId: UUID, signedAt: "2026-12-02T10:00:00Z" },
      error: null,
    }));
    const d: PublicDeps = {
      rpc,
      logoUrl: () => null,
      sign: async () => ({ url: "u" }),
      linkSecret: () => "s",
      sendSoon: async () => {},
      afterSign: vi.fn(async () => {}),
    };
    return { d, rpc };
  };
  const input = {
    token: TOKEN,
    documentSha256: SHA,
    signedName: "Ana",
    consentLocale: "es" as const,
  };
  const client = { ip: null, userAgent: null };
  const vars = { orgName: "Acme", documentName: "Recibo", sha256: SHA };

  it("rejects the document text for a payslip (consent_mismatch)", async () => {
    const { d } = deps();
    const r = await signDocument(
      { ...input, consentText: consentText("es", vars, "document") },
      client,
      d,
    );
    expect(r).toEqual({ status: "consent_mismatch" });
  });

  it("signs a payslip with the payslip text and the p version", async () => {
    const { d, rpc } = deps();
    const text = consentText("es", vars, "payslip");
    const r = await signDocument({ ...input, consentText: text }, client, d);
    expect(r.status).toBe("done");
    const call = rpc.mock.calls.find((c) => c[0] === "signature_sign") as unknown as [
      string,
      { p_consent: { version: string; text: string } },
    ];
    expect(call[1].p_consent.version).toBe("2027-01-p1");
    expect(call[1].p_consent.text).toBe(text);
  });

  it("prints a payslip receipt record", async () => {
    const payslipCtx = evidenceContextSchema.parse({
      ...ctx,
      document: { ...ctx.document, kind: "payslip" },
    });
    const bytes = await buildEvidencePdf(payslipCtx, {
      generatedAt: new Date("2026-12-03T00:00:00Z"),
    });
    const { PDFDocument } = await import("pdf-lib");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getTitle()).toContain("recibo de haberes");
  });
});
