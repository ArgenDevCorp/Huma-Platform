import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth.functions";
import {
  addRecruitingApplicationSchema,
  recruitingApplicationInputSchema,
  recruitingApplicationsInputSchema,
  rejectionReasonsInputSchema,
  saveRejectionReasonsSchema,
  transitionRecruitingApplicationSchema,
} from "@/lib/recruiting/application-schemas";
import { validateRecruitingInput } from "@/lib/recruiting/validate";

export const listRecruitingApplicationsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(recruitingApplicationsInputSchema))
  .handler(async ({ context, data }) => {
    const [{ requireRecruiting }, { listApplications }] = await Promise.all([
      import("@/server/recruiting/context"),
      import("@/server/recruiting/applications"),
    ]);
    return listApplications(await requireRecruiting(context.session, data.orgId, "view"), data);
  });

export const getRecruitingApplicationFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(recruitingApplicationInputSchema))
  .handler(async ({ context, data }) => {
    const [{ requireRecruiting }, { getApplication }] = await Promise.all([
      import("@/server/recruiting/context"),
      import("@/server/recruiting/applications"),
    ]);
    return getApplication(
      await requireRecruiting(context.session, data.orgId, "view"),
      data.jobId,
      data.applicationId,
    );
  });

export const addRecruitingApplicationFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(addRecruitingApplicationSchema))
  .handler(async ({ context, data }) => {
    const [{ requireRecruiting }, { addApplication }] = await Promise.all([
      import("@/server/recruiting/context"),
      import("@/server/recruiting/applications"),
    ]);
    return addApplication(await requireRecruiting(context.session, data.orgId, "edit"), data);
  });

export const transitionRecruitingApplicationFn = createServerFn({
  method: "POST",
})
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(transitionRecruitingApplicationSchema))
  .handler(async ({ context, data }) => {
    const [{ requireRecruiting }, { transitionApplication }] = await Promise.all([
      import("@/server/recruiting/context"),
      import("@/server/recruiting/applications"),
    ]);
    return transitionApplication(
      await requireRecruiting(context.session, data.orgId, "edit"),
      data,
    );
  });

export const listRejectionReasonsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(rejectionReasonsInputSchema))
  .handler(async ({ context, data }) => {
    const [{ requireRecruiting }, { listRejectionReasons }] = await Promise.all([
      import("@/server/recruiting/context"),
      import("@/server/recruiting/applications"),
    ]);
    return listRejectionReasons(await requireRecruiting(context.session, data.orgId, "view"));
  });

/** Owners and admins only (checked by the RPC). */
export const saveRejectionReasonsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(saveRejectionReasonsSchema))
  .handler(async ({ context, data }) => {
    const [{ requireRecruiting }, { saveRejectionReasons }] = await Promise.all([
      import("@/server/recruiting/context"),
      import("@/server/recruiting/applications"),
    ]);
    return saveRejectionReasons(
      await requireRecruiting(context.session, data.orgId, "edit"),
      data.reasons,
    );
  });
