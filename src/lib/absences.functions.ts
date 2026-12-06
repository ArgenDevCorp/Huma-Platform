/**
 * Absences server functions (B13 part D). Guards run in `requireModule` with the session that
 * `authMiddleware` injected (403 before anything else); the RPCs and RLS check again. Server
 * modules load inside handlers only.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import {
  absenceIdInput,
  absentPanelInput,
  adjustmentInput,
  archiveAbsenceTypeInput,
  balancesInput,
  createAbsenceInput,
  listAbsencesInput,
  previewAbsenceInput,
  rangeInput,
  updateAbsenceInput,
  upsertAbsenceTypeInput,
} from "@/lib/absences/schemas";
import { formDataValidator } from "@/lib/files/form-data";
import type { AppModule } from "@/lib/people/types";
import type { PeopleContext } from "@/server/people/context";
import type { Session } from "@/server/auth/session";

type Service = typeof import("@/server/absences/service");

/** Writers of absences (decision 17): the module editors and HR (records or payroll edit). */
const WRITERS: readonly AppModule[] = ["absences", "records", "payroll"];

function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PeopleError } = await import("@/server/people/context");
    throw new PeopleError("invalid");
  };
}

async function withAbsences<T>(
  session: Session,
  modules: readonly AppModule[],
  level: "view" | "edit",
  run: (s: Service, ctx: PeopleContext) => Promise<T>,
): Promise<T> {
  const [{ requireModule }, service] = await Promise.all([
    import("@/server/people/context"),
    import("@/server/absences/service"),
  ]);
  return run(service, await requireModule(session, modules, level));
}

export const listAbsenceTypesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withAbsences(context.session, ["absences"], "view", (s, ctx) => s.listAbsenceTypes(ctx)),
  );

export const upsertAbsenceTypeFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(upsertAbsenceTypeInput))
  .handler(({ data, context }) =>
    withAbsences(context.session, ["absences"], "edit", (s, ctx) =>
      s.upsertAbsenceType(ctx, data.id, data.type),
    ),
  );

export const archiveAbsenceTypeFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(archiveAbsenceTypeInput))
  .handler(({ data, context }) =>
    withAbsences(context.session, ["absences"], "edit", (s, ctx) =>
      s.archiveAbsenceType(ctx, data.id, data.archived),
    ),
  );

export const listAbsencesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(listAbsencesInput))
  .handler(({ data, context }) =>
    withAbsences(context.session, ["absences"], "view", (s, ctx) => s.listAbsences(ctx, data)),
  );

export const createAbsenceFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(createAbsenceInput))
  .handler(({ data, context }) =>
    withAbsences(context.session, WRITERS, "edit", (s, ctx) => s.createAbsence(ctx, data.absence)),
  );

export const updateAbsenceFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(updateAbsenceInput))
  .handler(({ data, context }) =>
    withAbsences(context.session, WRITERS, "edit", (s, ctx) =>
      s.updateAbsence(ctx, data.id, data.version, data.absence),
    ),
  );

export const cancelAbsenceFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(absenceIdInput))
  .handler(({ data, context }) =>
    withAbsences(context.session, WRITERS, "edit", (s, ctx) => s.cancelAbsence(ctx, data.id)),
  );

const proofFields = z.object({
  absenceId: z.string().uuid(),
  employeeId: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
});

/** FormData: `absenceId`, `employeeId`, `name`, `file` (PDF or image). */
export const attachAbsenceProofFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(formDataValidator(proofFields, "required"))
  .handler(({ data, context }) =>
    withAbsences(context.session, WRITERS, "edit", (s, ctx) => s.attachAbsenceProof(ctx, data)),
  );

export const getVacationBalancesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(balancesInput))
  .handler(({ data, context }) =>
    withAbsences(context.session, ["absences"], "view", (s, ctx) =>
      s.getVacationBalances(ctx, data),
    ),
  );

export const addBalanceAdjustmentFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(adjustmentInput))
  .handler(({ data, context }) =>
    withAbsences(context.session, ["absences", "payroll"], "edit", (s, ctx) =>
      s.addBalanceAdjustment(ctx, data),
    ),
  );

/** Calendar source: calendar or absences view; the type only with absences:view. */
export const listCalendarAbsencesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(rangeInput))
  .handler(({ data, context }) =>
    withAbsences(context.session, ["calendar", "absences"], "view", (s, ctx) =>
      s.listCalendarAbsences(ctx, data),
    ),
  );

/** Inicio panel: home:view here, plus absences or calendar view in the service. */
export const getAbsentPanelFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(absentPanelInput))
  .handler(({ data, context }) =>
    withAbsences(context.session, ["home"], "view", (s, ctx) => s.getAbsentPanel(ctx, data)),
  );

/**
 * Preview of an absence (B17 decision 20): writers (absences, records or payroll edit) or
 * absences:view. The balance part only with absences:view (checked in the service).
 */
export const previewAbsenceDaysFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(previewAbsenceInput))
  .handler(({ data, context }) =>
    withAbsences(context.session, [...WRITERS, "absences"], "view", (s, ctx) =>
      s.previewAbsenceDays(ctx, data),
    ),
  );
