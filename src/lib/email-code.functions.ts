/** B21 T13: email code sign-in (off unless `AUTH_METHODS` includes `email_code`). */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { safeRedirect } from "@/server/auth/redirect";
import { requestEmailCode, verifyEmailCode } from "@/server/auth/email-code";

const email = z.string().trim().toLowerCase().email().max(255);
const captchaToken = z.string().max(2048).optional();

export const requestEmailCodeFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ email, captchaToken }).parse(d))
  .handler(async ({ data }) => requestEmailCode(data.email, data.captchaToken));

export const verifyEmailCodeFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        email,
        code: z.string().trim().max(6),
        redirect: z.string().max(2048).optional(),
        captchaToken,
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const result = await verifyEmailCode(data.email, data.code, data.captchaToken);
    return result.ok ? { ok: true as const, to: safeRedirect(data.redirect, result.home) } : result;
  });
