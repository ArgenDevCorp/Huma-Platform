import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth.functions";
import { formDataValidator } from "@/lib/files/form-data";
import { recruitingApplicationInputSchema } from "@/lib/recruiting/application-schemas";
import { validateRecruitingInput } from "@/lib/recruiting/validate";

const filesService = () => import("@/server/recruiting/files");
const recruitingContext = () => import("@/server/recruiting/context");

export const getRecruitingCvFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(recruitingApplicationInputSchema))
  .handler(async ({ context, data }) => {
    const [{ requireRecruiting }, { getRecruitingCv }] = await Promise.all([
      recruitingContext(),
      filesService(),
    ]);
    return getRecruitingCv(await requireRecruiting(context.session, data.orgId, "view"), data);
  });

export const uploadRecruitingCvFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(formDataValidator(recruitingApplicationInputSchema, "required"))
  .handler(async ({ context, data }) => {
    const [{ requireRecruiting }, { uploadRecruitingCv }] = await Promise.all([
      recruitingContext(),
      filesService(),
    ]);
    return uploadRecruitingCv(await requireRecruiting(context.session, data.orgId, "edit"), data);
  });

/** Always invoke as a mutation. The download URL expires after 60 seconds. */
export const getRecruitingCvDownloadUrlFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(recruitingApplicationInputSchema))
  .handler(async ({ context, data }) => {
    const [{ requireRecruiting }, { getRecruitingCvDownloadUrl }, { setResponseHeader }] =
      await Promise.all([
        recruitingContext(),
        filesService(),
        import("@tanstack/react-start/server"),
      ]);
    setResponseHeader("Cache-Control", "private, no-store");
    return getRecruitingCvDownloadUrl(
      await requireRecruiting(context.session, data.orgId, "view"),
      data,
    );
  });
