/** Which lifecycle action a person offers to the caller (B22 T2, decision 11 guards). */
import type { EmployeeStage, ExitType, Lifecycle, ModuleAccess } from "./types";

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
  person: { lifecycle: Lifecycle; stage: EmployeeStage; exitType?: ExitType | null },
  access: ModuleAccess,
): LifecycleAction | null {
  const kind: LifecycleAction | null =
    // PL-02: an upcoming hire keeps "Iniciar onboarding" after its hire date, until someone
    // starts it (nothing moves the stage on its own).
    person.stage === "upcoming_hire"
      ? "onb"
      : person.lifecycle === "upcoming"
        ? person.stage === "onboarding"
          ? null
          : "onb"
        : person.lifecycle === "leaving"
          ? "cancel"
          : person.lifecycle === "exited"
            ? // PL-04: a cancelled hire is closed for good (the server refuses it too).
              person.exitType === "hire_cancelled"
              ? null
              : "react"
            : "off";
  return kind && allowedLifecycleActions(access)[kind] ? kind : null;
}

/**
 * PL-04 "Cancelar ingreso": a hire that has not happened, that is stage upcoming_hire (any
 * date, PL-02) or an onboarding started before the hire date. Same permission as hiring
 * (payroll or records edit), like public.cancel_hire.
 */
export function canCancelHire(
  person: { stage: EmployeeStage; hireDate: string },
  today: string,
  access: ModuleAccess,
): boolean {
  const notJoined =
    person.stage === "upcoming_hire" || (person.stage === "onboarding" && person.hireDate > today);
  return notJoined && (isEdit(access, "payroll") || isEdit(access, "records"));
}
