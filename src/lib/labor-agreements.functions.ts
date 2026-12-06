/**
 * Labor agreements server functions (B17 T6). Guards run in `requireModule` with the session that
 * `authMiddleware` injected (403 before anything else); the RPCs and RLS check again. Server
 * modules load inside handlers only.
 */
import { createServerFn } from "@tanstack/react-start";
import type { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import {
  agreementDaysInput,
  archiveAgreementInput,
  assignAgreementInput,
  createFromTemplateInput,
  deleteAssignmentInput,
  employeeRegimeInput,
  saveAgreementDaysInput,
  setDefaultInput,
  upsertAgreementInput,
} from "@/lib/labor-agreements/schemas";
import type { AppModule } from "@/lib/people/types";
import type { PeopleContext } from "@/server/people/context";
import type { Session } from "@/server/auth/session";

type Service = typeof import("@/server/labor-agreements/service");

/** Readers of agreements (decision 21). */
const READERS: readonly AppModule[] = ["absences", "payroll", "records"];
/** Editors of agreements, agreement days and defaults. */
const EDITORS: readonly AppModule[] = ["absences"];
/** Who may assign agreements to people (like loading absences). */
const ASSIGNERS: readonly AppModule[] = ["absences", "records", "payroll"];

function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PeopleError } = await import("@/server/people/context");
    throw new PeopleError("invalid");
  };
}

async function withAgreements<T>(
  session: Session,
  modules: readonly AppModule[],
  level: "view" | "edit",
  run: (s: Service, ctx: PeopleContext) => Promise<T>,
): Promise<T> {
  const [{ requireModule }, service] = await Promise.all([
    import("@/server/people/context"),
    import("@/server/labor-agreements/service"),
  ]);
  return run(service, await requireModule(session, modules, level));
}

export const listLaborAgreementsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withAgreements(context.session, READERS, "view", (s, ctx) => s.listLaborAgreements(ctx)),
  );

export const listAgreementTemplatesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withAgreements(context.session, READERS, "view", async (s) => s.listAgreementTemplates()),
  );

export const createAgreementFromTemplateFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(createFromTemplateInput))
  .handler(({ data, context }) =>
    withAgreements(context.session, EDITORS, "edit", (s, ctx) =>
      s.createAgreementFromTemplate(ctx, data.templateKey),
    ),
  );

export const upsertLaborAgreementFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(upsertAgreementInput))
  .handler(({ data, context }) =>
    withAgreements(context.session, EDITORS, "edit", (s, ctx) => s.upsertLaborAgreement(ctx, data)),
  );

export const archiveLaborAgreementFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(archiveAgreementInput))
  .handler(({ data, context }) =>
    withAgreements(context.session, EDITORS, "edit", (s, ctx) =>
      s.archiveLaborAgreement(ctx, data.id, data.archived),
    ),
  );

export const getAgreementDaysFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(agreementDaysInput))
  .handler(({ data, context }) =>
    withAgreements(context.session, READERS, "view", (s, ctx) => s.getAgreementDays(ctx, data)),
  );

export const saveAgreementDaysFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(saveAgreementDaysInput))
  .handler(({ data, context }) =>
    withAgreements(context.session, EDITORS, "edit", (s, ctx) => s.saveAgreementDays(ctx, data)),
  );

export const assignLaborAgreementFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(assignAgreementInput))
  .handler(({ data, context }) =>
    withAgreements(context.session, ASSIGNERS, "edit", (s, ctx) =>
      s.assignLaborAgreement(ctx, data),
    ),
  );

export const deleteAgreementAssignmentFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(deleteAssignmentInput))
  .handler(({ data, context }) =>
    withAgreements(context.session, ASSIGNERS, "edit", (s, ctx) =>
      s.deleteAgreementAssignment(ctx, data.id),
    ),
  );

export const setAgreementDefaultFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(setDefaultInput))
  .handler(({ data, context }) =>
    withAgreements(context.session, EDITORS, "edit", (s, ctx) => s.setAgreementDefault(ctx, data)),
  );

export const getEmployeeRegimeFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(employeeRegimeInput))
  .handler(({ data, context }) =>
    withAgreements(context.session, READERS, "view", (s, ctx) =>
      s.getEmployeeRegime(ctx, data.employeeId),
    ),
  );
