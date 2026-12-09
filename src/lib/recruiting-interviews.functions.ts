import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth.functions";
import { recruitingApplicationInputSchema } from "@/lib/recruiting/application-schemas";
import {
  addInterviewNoteInputSchema,
  interviewCommandSchema,
  interviewEvaluationInputSchema,
  interviewInputSchema,
} from "@/lib/recruiting/interview-schemas";
import { validateRecruitingInput } from "@/lib/recruiting/validate";
import type { Session } from "@/server/auth/session";
import type { PeopleContext } from "@/server/people/context";

type Interviews = typeof import("@/server/recruiting/interviews");

async function withInterviews<T>(
  session: Session,
  orgId: string,
  level: "view" | "edit",
  run: (interviews: Interviews, scope: PeopleContext) => Promise<T>,
) {
  const [{ requireRecruiting }, service] = await Promise.all([
    import("@/server/recruiting/context"),
    import("@/server/recruiting/interviews"),
  ]);
  return run(service, await requireRecruiting(session, orgId, level));
}

export const listRecruitingInterviewActivityFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(recruitingApplicationInputSchema))
  .handler(({ context, data }) =>
    withInterviews(context.session, data.orgId, "view", (service, scope) =>
      service.listInterviewActivity(scope, data),
    ),
  );

export const addRecruitingInterviewNoteFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(addInterviewNoteInputSchema))
  .handler(({ context, data }) =>
    withInterviews(context.session, data.orgId, "edit", (service, scope) =>
      service.addInterviewNote(scope, data),
    ),
  );

export const commandRecruitingInterviewFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(interviewCommandSchema))
  .handler(({ context, data }) =>
    withInterviews(context.session, data.orgId, "edit", (service, scope) =>
      service.commandInterview(scope, data),
    ),
  );

export const submitRecruitingInterviewEvaluationFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(interviewEvaluationInputSchema))
  .handler(({ context, data }) =>
    withInterviews(context.session, data.orgId, "view", (service, scope) =>
      service.submitInterviewEvaluation(scope, data),
    ),
  );

export const getRecruitingInterviewCalendarFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(interviewInputSchema))
  .handler(async ({ context, data }) => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "private, no-store");
    return withInterviews(context.session, data.orgId, "view", (service, scope) =>
      service.getInterviewCalendar(scope, data),
    );
  });
