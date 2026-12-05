/**
 * Public signing server functions (`/sign/$token`, docs/B6-DESIGN.md §7.2). No
 * `authMiddleware`: the token (plus the mailed code) is the credential. The global CSRF
 * middleware still applies to every POST. Only the GET resolve runs on page load; viewing,
 * codes, signing and declining are POSTs triggered by a click, so link scanners never act.
 */
import { createServerFn } from "@tanstack/react-start";
import type { z } from "zod";
import {
  declineInput,
  signatureTokenInput,
  signInput,
  verifyOtpInput,
} from "@/lib/signatures/schemas";

const service = () => import("@/server/signatures/public");

async function client() {
  const { clientIp } = await import("@/server/request-ip");
  const { getRequest } = await import("@tanstack/react-start/server");
  let userAgent: string | null = null;
  try {
    userAgent = getRequest().headers.get("user-agent");
  } catch {
    userAgent = null;
  }
  return { ip: clientIp(), userAgent };
}

function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { SignatureError } = await import("@/server/signatures/errors");
    throw new SignatureError("invalid");
  };
}

export const resolveSignatureFn = createServerFn({ method: "GET" })
  .validator(validate(signatureTokenInput))
  .handler(async ({ data }) => (await service()).resolveSignature(data.token, (await client()).ip));

export const viewSignatureDocumentFn = createServerFn({ method: "POST" })
  .validator(validate(signatureTokenInput))
  .handler(async ({ data }) => (await service()).viewSignatureDocument(data.token, await client()));

export const downloadSignatureEvidenceFn = createServerFn({ method: "POST" })
  .validator(validate(signatureTokenInput))
  .handler(async ({ data }) =>
    (await service()).downloadSignatureEvidence(data.token, await client()),
  );

export const requestSignatureOtpFn = createServerFn({ method: "POST" })
  .validator(validate(signatureTokenInput))
  .handler(async ({ data }) => (await service()).requestSignatureOtp(data.token, await client()));

export const verifySignatureOtpFn = createServerFn({ method: "POST" })
  .validator(validate(verifyOtpInput))
  .handler(async ({ data }) =>
    (await service()).verifySignatureOtp(data.token, data.code, await client()),
  );

export const signDocumentFn = createServerFn({ method: "POST" })
  .validator(validate(signInput))
  .handler(async ({ data }) =>
    (await service()).signDocument(
      {
        token: data.token,
        documentSha256: data.documentSha256,
        signedName: data.signedName,
        consentLocale: data.consentLocale,
        consentText: data.consentText,
      },
      await client(),
    ),
  );

export const declineDocumentFn = createServerFn({ method: "POST" })
  .validator(validate(declineInput))
  .handler(async ({ data }) =>
    (await service()).declineDocument(data.token, data.reason, await client()),
  );
