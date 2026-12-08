/**
 * Public signing flow (`/sign/$token`, docs/B6-DESIGN.md §2.5, §3, §7). No session: the
 * derived token is the credential, plus a 6-digit code mailed at signing time. Anything that
 * is not a 43-char base64url token is `invalid` without touching the database; otherwise only
 * `sha256(token)` goes to the service_role-only RPCs, which rate limit by IP and token and
 * re-validate everything in one transaction. Logs carry codes only: never the token, its
 * hash, the code, the name or the address.
 */
import {
  consentText,
  consentVersion,
  sha256Text,
  type ConsentLocale,
} from "@/lib/signatures/consent";
import { SIGNATURE_TOKEN } from "@/lib/signatures/schemas";
import type {
  DeclineResult,
  EvidenceDownloadResult,
  PublicSignatureState,
  RequestOtpResult,
  ResolvedSignature,
  SignResult,
  VerifyOtpResult,
  ViewDocumentResult,
} from "@/lib/signatures/types";
import { logoPublicUrl } from "../admin/branding";
import { sendSoon } from "../email/send-now";
import { serverEnv } from "../env";
import { signDownload } from "../files/storage";
import { checkIssuedLink, hashLinkToken } from "../links";
import { hashSignatureOtp, newSignatureOtp } from "../links/otp";
import { createAdminClient } from "../supabase";
import { SignatureError } from "./errors";
import { storeEvidenceSoon } from "./evidence";

export type PublicDeps = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { code?: string } | null }>;
  logoUrl: (path: string | null) => string | null;
  sign: (path: string, name: string) => Promise<{ url: string }>;
  linkSecret: () => string;
  sendSoon: (outboxId: string) => Promise<void>;
  afterSign: (recipientId: string) => Promise<void>;
};

export const defaultPublicDeps = (): PublicDeps => ({
  rpc: async (fn, args) => {
    const { data, error } = await createAdminClient().rpc(fn, args);
    return { data, error };
  },
  logoUrl: (path) => logoPublicUrl(path),
  sign: (path, name) => signDownload(path, name),
  linkSecret: () => serverEnv.linkSigningSecret,
  sendSoon: (id) => sendSoon(id),
  afterSign: (id) => storeEvidenceSoon(id),
});

export type ClientInfo = { ip: string | null; userAgent: string | null };

const STATES = new Set<PublicSignatureState>(["pending", "signed", "declined", "signed_offline"]);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const ua = (v: string | null) => (v ? v.slice(0, 300) : null);

async function call(
  deps: PublicDeps,
  fn: string,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const { data, error } = await deps.rpc(fn, args);
  if (error) {
    console.error(`signature.${fn}_failed`, error.code);
    throw new SignatureError("failed");
  }
  return obj(data);
}

/**
 * The stored nonce must re-derive this hash: send_document_for_signature, issue_signature_link,
 * send_generated_document_for_signature and dispatch/reissue of payslips are callable by
 * `authenticated` and store any hash they are given. Checked before every public RPC.
 */
async function issued(deps: PublicDeps, tokenHash: string): Promise<boolean> {
  const check = await checkIssuedLink(deps.rpc, "signature", tokenHash, deps.linkSecret);
  if (check === "failed") throw new SignatureError("failed");
  return check === "issued";
}

export async function resolveSignature(
  token: string,
  ip: string | null,
  deps: PublicDeps = defaultPublicDeps(),
): Promise<ResolvedSignature> {
  if (!SIGNATURE_TOKEN.test(token)) return { status: "invalid" };
  const tokenHash = await hashLinkToken(token);
  if (!(await issued(deps, tokenHash))) return { status: "invalid" };
  const r = await call(deps, "signature_resolve", {
    p_token_hash: tokenHash,
    p_ip: ip,
  });
  const status = str(r.status);
  if (status === "invalid" || status === "rate_limited") return { status };
  if (!STATES.has(status as PublicSignatureState)) {
    console.error("signature.resolve_unexpected_status");
    throw new SignatureError("failed");
  }
  const org = obj(r.org);
  const doc = obj(r.document);
  const signer = obj(r.signer);
  const otp = obj(r.otp);
  const logoPath = str(org.logoPath) || null;
  const sha = str(doc.sha256);
  if (!/^[0-9a-f]{64}$/.test(sha)) throw new SignatureError("failed");
  return {
    status: status as PublicSignatureState,
    org: {
      displayName: str(org.displayName),
      logoUrl: logoPath ? deps.logoUrl(logoPath) : null,
      locale: str(org.locale) === "en" ? "en" : "es",
      timezone: str(org.timezone) || "America/Argentina/Buenos_Aires",
    },
    document: {
      name: str(doc.name),
      kind: str(doc.kind) === "payslip" ? "payslip" : "document",
      message: str(doc.message) || null,
      sha256: sha,
      sizeBytes: typeof doc.sizeBytes === "number" ? doc.sizeBytes : null,
      dueDate: str(doc.dueDate) || null,
    },
    signer: { firstName: str(signer.firstName), emailMasked: str(signer.emailMasked) },
    otp: { verified: otp.verified === true, expiresAt: str(otp.expiresAt) || null },
    viewed: r.viewed === true,
    expiresAt: str(r.expiresAt) || null,
    signedAt: str(r.signedAt) || null,
    declinedAt: str(r.declinedAt) || null,
    evidenceReady: r.evidenceReady === true,
  };
}

const VIEW_PASSTHROUGH = new Set([
  "invalid",
  "rate_limited",
  "declined",
  "signed_offline",
  "document_changed",
  "file_unavailable",
]);

export async function viewSignatureDocument(
  token: string,
  client: ClientInfo,
  deps: PublicDeps = defaultPublicDeps(),
): Promise<ViewDocumentResult> {
  if (!SIGNATURE_TOKEN.test(token)) return { status: "invalid" };
  const tokenHash = await hashLinkToken(token);
  if (!(await issued(deps, tokenHash))) return { status: "invalid" };
  const r = await call(deps, "signature_view_document", {
    p_token_hash: tokenHash,
    p_ip: client.ip,
    p_user_agent: ua(client.userAgent),
  });
  const status = str(r.status);
  if (status === "ok" && str(r.object_path)) {
    const { url } = await deps.sign(str(r.object_path), str(r.download_name) || "documento.pdf");
    return { status: "ok", url };
  }
  if (VIEW_PASSTHROUGH.has(status)) return { status } as ViewDocumentResult;
  throw new SignatureError("failed");
}

export async function downloadSignatureEvidence(
  token: string,
  client: ClientInfo,
  deps: PublicDeps = defaultPublicDeps(),
): Promise<EvidenceDownloadResult> {
  if (!SIGNATURE_TOKEN.test(token)) return { status: "invalid" };
  const tokenHash = await hashLinkToken(token);
  if (!(await issued(deps, tokenHash))) return { status: "invalid" };
  const r = await call(deps, "signature_evidence_file", {
    p_token_hash: tokenHash,
    p_ip: client.ip,
  });
  const status = str(r.status);
  if (status === "ok" && str(r.object_path)) {
    const { url } = await deps.sign(str(r.object_path), str(r.download_name) || "constancia.pdf");
    return { status: "ok", url };
  }
  if (status === "not_ready" || status === "invalid" || status === "rate_limited")
    return { status };
  throw new SignatureError("failed");
}

const OTP_PASSTHROUGH = new Set([
  "invalid",
  "rate_limited",
  "signed",
  "declined",
  "signed_offline",
  "view_first",
]);

export async function requestSignatureOtp(
  token: string,
  client: ClientInfo,
  deps: PublicDeps = defaultPublicDeps(),
): Promise<RequestOtpResult> {
  if (!SIGNATURE_TOKEN.test(token)) return { status: "invalid" };
  let secret: string;
  try {
    secret = deps.linkSecret();
  } catch {
    console.error("signature.link_secret_missing");
    return { status: "link_secret_missing" };
  }
  const tokenHash = await hashLinkToken(token);
  if (!(await issued(deps, tokenHash))) return { status: "invalid" };
  const otp = await newSignatureOtp(secret, tokenHash);
  const r = await call(deps, "signature_request_otp", {
    p_token_hash: tokenHash,
    p_otp_nonce: otp.nonce,
    p_otp_hash: otp.hash,
    p_ip: client.ip,
    p_user_agent: ua(client.userAgent),
  });
  const status = str(r.status);
  if (status === "sent") {
    if (str(r.outboxId)) await deps.sendSoon(str(r.outboxId));
    return { status: "sent", expiresAt: str(r.expiresAt) };
  }
  if (OTP_PASSTHROUGH.has(status)) return { status } as RequestOtpResult;
  throw new SignatureError("failed");
}

const VERIFY_PASSTHROUGH = new Set([
  "verified",
  "invalid",
  "rate_limited",
  "signed",
  "declined",
  "signed_offline",
  "otp_expired",
  "otp_locked",
]);

export async function verifySignatureOtp(
  token: string,
  code: string,
  client: ClientInfo,
  deps: PublicDeps = defaultPublicDeps(),
): Promise<VerifyOtpResult> {
  if (!SIGNATURE_TOKEN.test(token)) return { status: "invalid" };
  const tokenHash = await hashLinkToken(token);
  if (!(await issued(deps, tokenHash))) return { status: "invalid" };
  const r = await call(deps, "signature_verify_otp", {
    p_token_hash: tokenHash,
    p_otp_hash: await hashSignatureOtp(tokenHash, code),
    p_ip: client.ip,
    p_user_agent: ua(client.userAgent),
  });
  const status = str(r.status);
  if (status === "otp_invalid") {
    return { status, remaining: typeof r.remaining === "number" ? r.remaining : 0 };
  }
  if (VERIFY_PASSTHROUGH.has(status)) return { status } as VerifyOtpResult;
  throw new SignatureError("failed");
}

const SIGN_PASSTHROUGH = new Set([
  "invalid",
  "rate_limited",
  "signed",
  "declined",
  "signed_offline",
  "document_changed",
  "view_first",
  "otp_required",
  "consent_mismatch",
  "invalid_input",
]);

export type SignInput = {
  token: string;
  documentSha256: string;
  signedName: string;
  consentLocale: ConsentLocale;
  consentText: string;
};

export async function signDocument(
  input: SignInput,
  client: ClientInfo,
  deps: PublicDeps = defaultPublicDeps(),
): Promise<SignResult> {
  if (!SIGNATURE_TOKEN.test(input.token)) return { status: "invalid" };
  // Rebuild the consent text from database values with the same function as the page: what is
  // stored is exactly what was shown, never a text the client made up. resolveSignature also
  // rejects a link whose stored nonce does not re-derive the hash (issued()).
  const resolved = await resolveSignature(input.token, client.ip, deps);
  if (resolved.status !== "pending") return { status: resolved.status };
  // B15: text and version follow the kind read from the database (decision 29).
  const kind = resolved.document.kind;
  const expected = consentText(
    input.consentLocale,
    {
      orgName: resolved.org.displayName,
      documentName: resolved.document.name,
      sha256: resolved.document.sha256,
    },
    kind,
  );
  if (expected !== input.consentText) return { status: "consent_mismatch" };

  const r = await call(deps, "signature_sign", {
    p_token_hash: await hashLinkToken(input.token),
    p_document_sha256: input.documentSha256,
    p_signed_name: input.signedName,
    p_consent: {
      version: consentVersion(kind),
      locale: input.consentLocale,
      text: expected,
      textSha256: await sha256Text(expected),
    },
    p_ip: client.ip,
    p_user_agent: ua(client.userAgent),
  });
  const status = str(r.status);
  if (status === "signed" && str(r.recipientId) && str(r.signedAt)) {
    // A second call on a signed link also answers `signed` but without recipientId.
    await deps.afterSign(str(r.recipientId));
    return { status: "done", signedAt: str(r.signedAt) };
  }
  if (SIGN_PASSTHROUGH.has(status)) return { status } as SignResult;
  throw new SignatureError("failed");
}

const DECLINE_PASSTHROUGH = new Set([
  "invalid",
  "rate_limited",
  "signed",
  "declined",
  "signed_offline",
  "view_first",
  "otp_required",
  "invalid_input",
]);

export async function declineDocument(
  token: string,
  reason: string,
  client: ClientInfo,
  deps: PublicDeps = defaultPublicDeps(),
): Promise<DeclineResult> {
  if (!SIGNATURE_TOKEN.test(token)) return { status: "invalid" };
  const tokenHash = await hashLinkToken(token);
  if (!(await issued(deps, tokenHash))) return { status: "invalid" };
  const r = await call(deps, "signature_decline", {
    p_token_hash: tokenHash,
    p_reason: reason,
    p_ip: client.ip,
    p_user_agent: ua(client.userAgent),
  });
  const status = str(r.status);
  if (status === "declined" && str(r.declinedAt))
    return { status: "done", declinedAt: str(r.declinedAt) };
  if (DECLINE_PASSTHROUGH.has(status)) return { status } as DeclineResult;
  throw new SignatureError("failed");
}
