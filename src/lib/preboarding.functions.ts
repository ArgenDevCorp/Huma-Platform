/**
 * Public preboarding server functions (design 3.2, 5). No `authMiddleware`: the token is the
 * credential. The CSRF request middleware still applies. Every call hashes the token and goes
 * through a `service_role`-only RPC that rate limits and re-validates the link.
 */
import { createServerFn } from "@tanstack/react-start";
import { formDataValidator } from "@/lib/files/form-data";
import { validateFiles } from "@/lib/files/server-fn";
import {
  consentPreboardingInput,
  resolvePreboardingInput,
  submitPreboardingInput,
  uploadPreboardingFields,
} from "@/lib/preboarding/schemas";

const service = () => import("@/server/preboarding/service");
const ip = async () => (await import("@/server/request-ip")).clientIp();

export const resolvePreboardingFn = createServerFn({ method: "GET" })
  .inputValidator(validateFiles(resolvePreboardingInput))
  .handler(async ({ data }) => (await service()).resolvePreboarding(data.token, await ip()));

export const consentPreboardingFn = createServerFn({ method: "POST" })
  .inputValidator(validateFiles(consentPreboardingInput))
  .handler(async ({ data }) => {
    const { getRequestHeader } = await import("@tanstack/react-start/server");
    let userAgent: string | null = null;
    try {
      userAgent = getRequestHeader("user-agent") ?? null;
    } catch {
      userAgent = null;
    }
    return (await service()).consentPreboarding(data, { ip: await ip(), userAgent });
  });

/** FormData: `token`, `name`, `category` (slug, default personal), `file`. */
export const uploadPreboardingFileFn = createServerFn({ method: "POST" })
  .inputValidator(formDataValidator(uploadPreboardingFields, "required"))
  .handler(async ({ data }) => (await service()).uploadPreboardingFile(data, await ip()));

export const submitPreboardingFn = createServerFn({ method: "POST" })
  .inputValidator(validateFiles(submitPreboardingInput))
  .handler(async ({ data }) => (await service()).submitPreboarding(data, await ip()));
