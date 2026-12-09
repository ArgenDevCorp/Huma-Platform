import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const slug = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const address = z.object({ orgSlug: slug, jobSlug: slug });
const tokenInput = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });

export const getPublicApplyDefinitionFn = createServerFn({ method: "GET" })
  .validator((input: z.input<typeof address>) => {
    const parsed = address.safeParse(input);
    return parsed.success ? parsed.data : null;
  })
  .handler(async ({ data }) => {
    if (!data) return null;
    const { getDefinition } = await import("@/server/recruiting/public-apply");
    return getDefinition(data.orgSlug, data.jobSlug);
  });

export const capturePublicApplicationFn = createServerFn({ method: "POST" })
  .validator((input: FormData) => z.instanceof(FormData).parse(input))
  .handler(async ({ data }) => {
    const { captureApplication } = await import("@/server/recruiting/public-apply");
    return captureApplication(data);
  });

export const inspectPublicApplicationFn = createServerFn({ method: "GET" })
  .validator((input: z.input<typeof tokenInput>) => tokenInput.parse(input))
  .handler(async ({ data }) => {
    const { inspectApplication } = await import("@/server/recruiting/public-apply");
    return inspectApplication(data.token);
  });

export const confirmPublicApplicationFn = createServerFn({ method: "POST" })
  .validator((input: z.input<typeof tokenInput>) => tokenInput.parse(input))
  .handler(async ({ data }) => {
    const { confirmApplication } = await import("@/server/recruiting/public-apply");
    return confirmApplication(data.token);
  });

export const resendPublicApplicationFn = createServerFn({ method: "POST" })
  .validator((input: z.input<typeof tokenInput>) => tokenInput.parse(input))
  .handler(async ({ data }) => {
    const { resendApplication } = await import("@/server/recruiting/public-apply");
    return resendApplication(data.token);
  });
