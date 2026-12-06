/**
 * Passkey server functions (B21 part A). Tokens never reach the browser: it only gets WebAuthn
 * options and sends back the credential JSON.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import * as passkeys from "@/server/auth/passkeys";
import { safeRedirect } from "@/server/auth/redirect";

/** Credential JSON from `navigator.credentials` (max 16 KB serialized). */
const credential = z
  .record(z.string(), z.unknown())
  .refine((value) => JSON.stringify(value).length <= 16_384, "credential_too_large");
const challengeId = z.string().uuid();
const friendlyName = z.string().trim().min(1).max(120);

export const passkeyLoginOptionsFn = createServerFn({ method: "POST" }).handler(async () =>
  passkeys.loginOptions(),
);

export const passkeyLoginVerifyFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({ challengeId, credential, redirect: z.string().max(2048).optional() }).parse(d),
  )
  .handler(async ({ data }) => {
    const result = await passkeys.loginVerify(data.challengeId, data.credential);
    return result.ok ? { ok: true as const, to: safeRedirect(data.redirect, result.home) } : result;
  });

export const passkeyRegisterOptionsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => passkeys.registerOptions(context.session));

export const passkeyRegisterVerifyFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) =>
    z.object({ challengeId, credential, friendlyName: friendlyName.optional() }).parse(d),
  )
  .handler(async ({ data, context }) =>
    passkeys.registerVerify(
      context.session,
      data.challengeId,
      data.credential,
      data.friendlyName ?? null,
    ),
  );

export const listPasskeysFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => passkeys.listPasskeys(context.session));

export const renamePasskeyFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => z.object({ passkeyId: z.string().uuid(), friendlyName }).parse(d))
  .handler(async ({ data, context }) =>
    passkeys.renamePasskey(context.session, data.passkeyId, data.friendlyName),
  );

export const deletePasskeyFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => z.object({ passkeyId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => passkeys.deletePasskey(context.session, data.passkeyId));
