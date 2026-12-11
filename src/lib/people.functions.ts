/**
 * People server functions (design 2.2). Guards run in `requireModule` with the session that
 * `authMiddleware` injected; server modules load inside handlers so nothing under
 * src/server reaches the client bundle.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { authMiddleware } from "@/lib/auth.functions";
import {
  cancelHireInput,
  checklistTemplateInput,
  checklistsInput,
  draftIdInput,
  employeeIdInput,
  employeePatch,
  exportPeopleInput,
  hireInput,
  issuePreboardingLinkInput,
  peoplePageInput,
  personalPatch,
  saveChecklistInput,
  resetChecklistTemplateInput,
  saveChecklistTemplateInput,
  saveDraftInput,
  sensitivePatch,
  startOffboardingInput,
  uuid,
} from "@/lib/people/schemas";
import type { AppModule } from "@/lib/people/types";
import type { PeopleContext } from "@/server/people/context";
import type { Session } from "@/server/auth/session";

type Service = typeof import("@/server/people/service");

/** zod validation that answers 400 `invalid` instead of a generic 500. */
function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PeopleError } = await import("@/server/people/context");
    throw new PeopleError("invalid");
  };
}

async function withPeople<T>(
  session: Session,
  modules: readonly AppModule[] | "member",
  level: "view" | "edit",
  run: (s: Service, ctx: PeopleContext) => Promise<T> | T,
): Promise<T> {
  const [{ requireModule }, service] = await Promise.all([
    import("@/server/people/context"),
    import("@/server/people/service"),
  ]);
  return run(service, await requireModule(session, modules, level));
}

const EDIT_PEOPLE = ["payroll", "records"] as const;

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/** Never 403 for a member: RLS returns no rows when they cannot read people. */
export const listRosterFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withPeople(context.session, "member", "view", (s, c) => s.listRoster(c)),
  );

/** B22 "Personas": decision 11 matrix applied in the service. */
export const listPeoplePageFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(peoplePageInput))
  .handler(({ data, context }) =>
    withPeople(context.session, EDIT_PEOPLE, "view", (s, c) => s.listPeoplePage(c, data)),
  );

export const exportPeopleFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(exportPeopleInput))
  .handler(({ data, context }) =>
    withPeople(context.session, EDIT_PEOPLE, "view", (s, c) => s.exportPeople(c, data)),
  );

export const getEmployeeOverviewFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(employeeIdInput))
  .handler(({ data, context }) =>
    withPeople(context.session, EDIT_PEOPLE, "view", (s, c) =>
      s.getEmployeeOverview(c, data.employeeId),
    ),
  );

export const getMyAccessFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withPeople(context.session, "member", "view", (s, c) => s.getMyAccess(c)),
  );

export const getOrgCatalogFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withPeople(context.session, "member", "view", (s, c) => s.getOrgCatalog(c)),
  );

export const getEmployeeDetailFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(employeeIdInput))
  .handler(({ data, context }) =>
    withPeople(context.session, ["records", "payroll"], "view", (s, c) =>
      s.getEmployeeDetail(c, data.employeeId),
    ),
  );

export const previewNextFileNumberFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withPeople(context.session, EDIT_PEOPLE, "edit", (s, c) => s.previewNextFileNumber(c)),
  );

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

export const hireEmployeeFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(hireInput))
  .handler(({ data, context }) =>
    withPeople(context.session, EDIT_PEOPLE, "edit", (s, c) => s.hireEmployee(c, data)),
  );

export const startOnboardingFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(employeeIdInput))
  .handler(({ data, context }) =>
    withPeople(context.session, ["payroll", "onboarding"], "edit", (s, c) =>
      s.transition(c, "start_onboarding", data.employeeId),
    ),
  );

export const completeOnboardingFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(employeeIdInput))
  .handler(({ data, context }) =>
    withPeople(context.session, ["onboarding"], "edit", (s, c) =>
      s.transition(c, "complete_onboarding", data.employeeId),
    ),
  );

/** PL-04: same permission as hiring (payroll or records edit). */
export const cancelHireFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(cancelHireInput))
  .handler(({ data, context }) =>
    withPeople(context.session, EDIT_PEOPLE, "edit", (s, c) => s.cancelHire(c, data)),
  );

/** PL-04: undoes a cancelled hire; same permission as cancelling it. */
export const reopenCancelledHireFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(employeeIdInput))
  .handler(({ data, context }) =>
    withPeople(context.session, EDIT_PEOPLE, "edit", (s, c) =>
      s.reopenCancelledHire(c, data.employeeId),
    ),
  );

export const startOffboardingFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(startOffboardingInput))
  .handler(({ data, context }) =>
    withPeople(context.session, ["payroll", "offboarding"], "edit", (s, c) =>
      s.startOffboarding(c, data),
    ),
  );

export const cancelExitFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(employeeIdInput))
  .handler(({ data, context }) =>
    withPeople(context.session, ["payroll", "offboarding"], "edit", (s, c) =>
      s.transition(c, "cancel_exit", data.employeeId),
    ),
  );

export const completeOffboardingFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(employeeIdInput))
  .handler(({ data, context }) =>
    withPeople(context.session, ["offboarding"], "edit", (s, c) =>
      s.transition(c, "complete_offboarding", data.employeeId),
    ),
  );

export const reactivateEmployeeFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(employeeIdInput))
  .handler(({ data, context }) =>
    withPeople(context.session, ["payroll"], "edit", (s, c) =>
      s.transition(c, "reactivate_employee", data.employeeId),
    ),
  );

export const updateEmployeeFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ employeeId: uuid, patch: employeePatch })))
  .handler(({ data, context }) =>
    withPeople(context.session, ["records", "payroll"], "edit", (s, c) =>
      s.updateEmployee(c, "update_employee", data.employeeId, data.patch),
    ),
  );

export const updateEmployeePersonalFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ employeeId: uuid, patch: personalPatch })))
  .handler(({ data, context }) =>
    withPeople(context.session, ["records"], "edit", (s, c) =>
      s.updateEmployee(c, "update_employee_personal", data.employeeId, data.patch),
    ),
  );

export const updateEmployeeSensitiveFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ employeeId: uuid, patch: sensitivePatch })))
  .handler(({ data, context }) =>
    withPeople(context.session, ["records"], "edit", (s, c) =>
      s.updateEmployee(c, "update_employee_sensitive", data.employeeId, data.patch),
    ),
  );

// ---------------------------------------------------------------------------
// Drafts
// ---------------------------------------------------------------------------

export const listDraftsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withPeople(context.session, EDIT_PEOPLE, "edit", (s, c) => s.listDrafts(c)),
  );

/** One whole draft to resume it; decrypting is audited (POST: never prefetched or cached). */
export const getDraftFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(draftIdInput))
  .handler(({ data, context }) =>
    withPeople(context.session, EDIT_PEOPLE, "edit", (s, c) => s.getDraft(c, data.id)),
  );

export const saveDraftFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(saveDraftInput))
  .handler(({ data, context }) =>
    withPeople(context.session, EDIT_PEOPLE, "edit", (s, c) => s.saveDraft(c, data)),
  );

export const deleteDraftFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(draftIdInput))
  .handler(({ data, context }) =>
    withPeople(context.session, EDIT_PEOPLE, "edit", (s, c) => s.deleteDraft(c, data.id)),
  );

// ---------------------------------------------------------------------------
// Checklists
// ---------------------------------------------------------------------------

export const listChecklistsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(checklistsInput))
  .handler(({ data, context }) =>
    withPeople(context.session, [data.kind], "view", (s, c) => s.listChecklists(c, data.kind)),
  );

export const saveChecklistFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(saveChecklistInput))
  .handler(({ data, context }) =>
    withPeople(context.session, [data.kind], "edit", (s, c) => s.saveChecklist(c, data)),
  );

// PL-07: company checklist templates (read with the module's view, edited with its edit).
export const getChecklistTemplateFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(checklistTemplateInput))
  .handler(({ data, context }) =>
    withPeople(context.session, [data.kind], "view", (s, c) =>
      s.getChecklistTemplate(c, data.kind),
    ),
  );

export const saveChecklistTemplateFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(saveChecklistTemplateInput))
  .handler(({ data, context }) =>
    withPeople(context.session, [data.kind], "edit", (s, c) => s.saveChecklistTemplate(c, data)),
  );

export const resetChecklistTemplateFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(resetChecklistTemplateInput))
  .handler(({ data, context }) =>
    withPeople(context.session, [data.kind], "edit", (s, c) => s.resetChecklistTemplate(c, data)),
  );

// ---------------------------------------------------------------------------
// Preboarding
// ---------------------------------------------------------------------------

export const issuePreboardingLinkFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(issuePreboardingLinkInput.extend({ send: z.boolean().optional() })))
  .handler(({ data, context }) =>
    withPeople(context.session, ["onboarding", "payroll"], "edit", (s, c) =>
      s.issuePreboardingLink(c, data.employeeId, data.collectSensitive, data.send === true),
    ),
  );

/** The live link (rebuilt from its nonce, so it can be copied again) and the mail options. */
export const preboardingLinkStatusFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(employeeIdInput))
  .handler(({ data, context }) =>
    withPeople(context.session, ["onboarding", "payroll"], "edit", (s, c) =>
      s.preboardingLinkStatus(c, data.employeeId),
    ),
  );

/** Mails the live link again to the new hire's personal address (B4 T4). */
export const sendPreboardingLinkFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(employeeIdInput))
  .handler(({ data, context }) =>
    withPeople(context.session, ["onboarding", "payroll"], "edit", (s, c) =>
      s.sendPreboardingLink(c, data.employeeId),
    ),
  );

export type { HireInput, EmployeePatch, PersonalPatch, SensitivePatch } from "@/lib/people/schemas";
