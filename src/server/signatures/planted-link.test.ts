/**
 * Planted signature links: send_document_for_signature, issue_signature_link,
 * send_generated_document_for_signature and dispatch/reissue of payslips are callable by
 * `authenticated` and store any {tokenNonce, tokenHash}. A member who stores the hash of a
 * token of their choosing must not reach any public RPC with it: every entry point re-derives
 * the token from the stored nonce first.
 */
import { describe, expect, it, vi } from "vitest";
import { consentText } from "@/lib/signatures/consent";
import { deriveLinkToken, hashLinkToken } from "../links";
import {
  declineDocument,
  downloadSignatureEvidence,
  requestSignatureOtp,
  resolveSignature,
  signDocument,
  verifySignatureOtp,
  viewSignatureDocument,
  type PublicDeps,
} from "./public";
import { SignatureError } from "./errors";

vi.mock("../supabase", () => ({
  createAdminClient: () => {
    throw new Error("no admin client in unit tests");
  },
}));

const SECRET = "worker-secret";
const NONCE = "Q".repeat(22);
const ISSUED = await deriveLinkToken(SECRET, "signature", NONCE);
// What the attacker chose; its hash is what they stored next to some nonce.
const PLANTED = "AttackerChosenToken_0123456789abcdefghijklm";
const SHA = "c".repeat(64);
const client = { ip: "10.0.0.1", userAgent: "ua" };

function deps(lookup: unknown, opts: { secret?: string; lookupError?: boolean } = {}) {
  const rpc = vi.fn(async (fn: string, _args: Record<string, unknown>) => {
    if (fn === "link_token_nonce") {
      return opts.lookupError
        ? { data: null, error: { code: "XX000" } }
        : { data: lookup, error: null };
    }
    if (fn === "signature_resolve") {
      return {
        data: {
          status: "pending",
          org: { displayName: "Acme", locale: "es" },
          document: { name: "Doc", sha256: SHA },
          signer: {},
          otp: { verified: true },
        },
        error: null,
      };
    }
    return { data: { status: "signed", recipientId: "r", signedAt: "t" }, error: null };
  });
  const d: PublicDeps = {
    rpc,
    logoUrl: () => null,
    sign: async () => ({ url: "u" }),
    linkSecret: () => opts.secret ?? SECRET,
    sendSoon: async () => {},
    afterSign: async () => {},
  };
  return { d, rpc };
}

const entryPoints = (token: string, d: PublicDeps) => [
  () => resolveSignature(token, client.ip, d),
  () => viewSignatureDocument(token, client, d),
  () => downloadSignatureEvidence(token, client, d),
  () => requestSignatureOtp(token, client, d),
  () => verifySignatureOtp(token, "123456", client, d),
  () => declineDocument(token, "no", client, d),
  () =>
    signDocument(
      {
        token,
        documentSha256: SHA,
        signedName: "Ana",
        consentLocale: "es",
        consentText: consentText("es", { orgName: "Acme", documentName: "Doc", sha256: SHA }),
      },
      client,
      d,
    ),
];

describe("planted signature links", () => {
  it("answers invalid at every entry point when the stored nonce does not re-derive the hash", async () => {
    // The attacker stored hash(PLANTED) with a nonce of their choosing.
    const { d, rpc } = deps({ found: true, nonce: "A".repeat(22) });
    for (const run of entryPoints(PLANTED, d)) {
      expect(await run()).toEqual({ status: "invalid" });
    }
    const fns = rpc.mock.calls.map((c) => c[0]);
    expect(new Set(fns)).toEqual(new Set(["link_token_nonce"]));
    expect(rpc.mock.calls[0][1]).toEqual({
      p_purpose: "signature",
      p_token_hash: await hashLinkToken(PLANTED),
    });
  });

  it("rejects an unknown hash, a missing secret and a nonce of another purpose", async () => {
    for (const { d, rpc } of [
      deps({ found: false }),
      deps({ found: true, nonce: NONCE }, { secret: "" }),
      deps({ found: true, nonce: null }),
    ]) {
      for (const run of entryPoints(ISSUED, d)) {
        expect(await run()).toEqual({ status: "invalid" });
      }
      expect(rpc.mock.calls.every((c) => c[0] === "link_token_nonce")).toBe(true);
    }
    // A survey token for the same nonce is not a signature token.
    const surveyToken = await deriveLinkToken(SECRET, "survey", NONCE);
    const { d, rpc } = deps({ found: true, nonce: NONCE });
    expect(await resolveSignature(surveyToken, null, d)).toEqual({ status: "invalid" });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("fails (never proceeds) when the lookup errors", async () => {
    const { d, rpc } = deps(null, { lookupError: true });
    await expect(resolveSignature(ISSUED, null, d)).rejects.toThrow(SignatureError);
    await expect(declineDocument(ISSUED, "x", client, d)).rejects.toThrow(SignatureError);
    expect(rpc.mock.calls.every((c) => c[0] === "link_token_nonce")).toBe(true);
  });

  it("lets a link the server derived through to the public RPCs", async () => {
    const { d, rpc } = deps({ found: true, nonce: NONCE });
    expect((await resolveSignature(ISSUED, null, d)).status).toBe("pending");
    expect(await declineDocument(ISSUED, "x", client, d)).toEqual({ status: "signed" });
    expect(rpc.mock.calls.map((c) => c[0])).toEqual([
      "link_token_nonce",
      "signature_resolve",
      "link_token_nonce",
      "signature_decline",
    ]);
  });
});
