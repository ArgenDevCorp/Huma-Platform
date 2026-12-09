import { createServerFn } from "@tanstack/react-start";

import { authMiddleware } from "@/lib/auth.functions";
import { recruitingHireInputSchema, type RecruitingHireInput } from "@/lib/recruiting/hire-schemas";

export const confirmRecruitingHireFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(async (input: RecruitingHireInput) => {
    const parsed = recruitingHireInputSchema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PeopleError } = await import("@/server/people/context");
    throw new PeopleError("invalid");
  })
  .handler(async ({ context, data }) => {
    const { requireModule } = await import("@/server/people/context");
    const scope = await requireModule(context.session, ["recruiting"], "edit");
    const { confirmHire } = await import("@/server/recruiting/hire");
    return confirmHire(scope, data);
  });
