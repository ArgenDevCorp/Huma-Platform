/**
 * "Mis pendientes" (employee portal): onboarding steps whose responsible is the caller. The
 * RPCs bind everything to auth.uid() (private.current_employee) and check the responsibility.
 */
import { toPortalTasks, type PortalOnboardingTask } from "@/lib/portal/tasks";
import { failDb } from "../people/context";
import type { PortalContext } from "./context";

export async function listMyOnboardingTasks(ctx: PortalContext): Promise<PortalOnboardingTask[]> {
  const { data, error } = await ctx.db.rpc("portal_my_onboarding_tasks", { p_org: ctx.orgId });
  if (error) failDb(error, "portal_my_onboarding_tasks");
  return toPortalTasks(data);
}

export async function completeMyOnboardingTask(
  ctx: PortalContext,
  input: { employeeId: string; stepId: number },
): Promise<{ ok: true; alreadyDone: boolean }> {
  const { data, error } = await ctx.db.rpc("portal_complete_onboarding_task", {
    p_org: ctx.orgId,
    p_employee: input.employeeId,
    p_step: input.stepId,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "portal_complete_onboarding_task");
  const r = (data ?? {}) as { alreadyDone?: unknown };
  return { ok: true, alreadyDone: r.alreadyDone === true };
}
