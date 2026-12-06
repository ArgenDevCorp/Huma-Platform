/** Which lifecycle action a person offers to the caller (B22 T2, decision 11 guards). */
import type { EmployeeStage, Lifecycle, ModuleAccess } from "./types";

export type LifecycleAction = "onb" | "cancel" | "react" | "off";

const isEdit = (access: ModuleAccess, m: keyof ModuleAccess) => access[m] === "edit";

/** Same guards as the server functions (the server enforces them anyway). */
export function allowedLifecycleActions(access: ModuleAccess): Record<LifecycleAction, boolean> {
  return {
    onb: isEdit(access, "payroll") || isEdit(access, "onboarding"),
    off: isEdit(access, "payroll") || isEdit(access, "offboarding"),
    cancel: isEdit(access, "payroll") || isEdit(access, "offboarding"),
    react: isEdit(access, "payroll"),
  };
}

export function lifecycleActionFor(
  person: { lifecycle: Lifecycle; stage: EmployeeStage },
  access: ModuleAccess,
): LifecycleAction | null {
  const kind: LifecycleAction | null =
    person.lifecycle === "upcoming"
      ? person.stage === "onboarding"
        ? null
        : "onb"
      : person.lifecycle === "leaving"
        ? "cancel"
        : person.lifecycle === "exited"
          ? "react"
          : "off";
  return kind && allowedLifecycleActions(access)[kind] ? kind : null;
}
