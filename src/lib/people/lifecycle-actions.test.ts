import { describe, expect, it } from "vitest";
import { APP_MODULES, type AppModule, type ModuleAccess } from "./types";
import { canCancelHire, canReopenHire, lifecycleActionFor } from "./lifecycle-actions";

function accessOf(partial: Partial<Record<AppModule, "view" | "edit">>): ModuleAccess {
  const base = Object.fromEntries(APP_MODULES.map((m) => [m, "none"])) as ModuleAccess;
  return { ...base, ...partial };
}
const payrollEdit = accessOf({ payroll: "edit" });

describe("lifecycleActionFor", () => {
  it("maps each lifecycle to the action Nómina offered in every tab", () => {
    expect(lifecycleActionFor({ lifecycle: "upcoming", stage: "upcoming_hire" }, payrollEdit)).toBe(
      "onb",
    );
    expect(
      lifecycleActionFor({ lifecycle: "upcoming", stage: "onboarding" }, payrollEdit),
    ).toBeNull();
    expect(lifecycleActionFor({ lifecycle: "leaving", stage: "offboarding" }, payrollEdit)).toBe(
      "cancel",
    );
    expect(lifecycleActionFor({ lifecycle: "exited", stage: "exited" }, payrollEdit)).toBe("react");
    expect(lifecycleActionFor({ lifecycle: "active", stage: "active" }, payrollEdit)).toBe("off");
  });

  it("applies the guards of decision 11", () => {
    const onb = accessOf({ onboarding: "edit" });
    const off = accessOf({ offboarding: "edit" });
    const view = accessOf({ payroll: "view", records: "edit" });
    expect(lifecycleActionFor({ lifecycle: "upcoming", stage: "upcoming_hire" }, onb)).toBe("onb");
    expect(lifecycleActionFor({ lifecycle: "active", stage: "active" }, onb)).toBeNull();
    expect(lifecycleActionFor({ lifecycle: "active", stage: "active" }, off)).toBe("off");
    expect(lifecycleActionFor({ lifecycle: "leaving", stage: "offboarding" }, off)).toBe("cancel");
    expect(lifecycleActionFor({ lifecycle: "exited", stage: "exited" }, off)).toBeNull();
    for (const lifecycle of ["upcoming", "active", "leaving", "exited"] as const) {
      expect(lifecycleActionFor({ lifecycle, stage: "active" }, view)).toBeNull();
    }
  });

  it("PL-02: offers Iniciar onboarding to an upcoming hire whose date already passed", () => {
    // deriveLifecycle says "active" once the hire date arrives; the stage still says upcoming.
    expect(lifecycleActionFor({ lifecycle: "active", stage: "upcoming_hire" }, payrollEdit)).toBe(
      "onb",
    );
    expect(
      lifecycleActionFor(
        { lifecycle: "active", stage: "upcoming_hire" },
        accessOf({ onboarding: "edit" }),
      ),
    ).toBe("onb");
    expect(
      lifecycleActionFor(
        { lifecycle: "active", stage: "upcoming_hire" },
        accessOf({ payroll: "view" }),
      ),
    ).toBeNull();
  });

  it("PL-04: a cancelled hire cannot be reactivated", () => {
    expect(
      lifecycleActionFor(
        { lifecycle: "exited", stage: "exited", hireCancelled: true },
        payrollEdit,
      ),
    ).toBeNull();
    expect(
      lifecycleActionFor(
        { lifecycle: "exited", stage: "exited", hireCancelled: false },
        payrollEdit,
      ),
    ).toBe("react");
  });
});

describe("canCancelHire", () => {
  const today = "2027-01-10";
  const recordsEdit = accessOf({ records: "edit" });

  it("allows hires that have not happened, with payroll or records edit", () => {
    expect(
      canCancelHire({ stage: "upcoming_hire", hireDate: "2027-02-01" }, today, payrollEdit),
    ).toBe(true);
    // PL-02: the onboarding never started, even after the date.
    expect(
      canCancelHire({ stage: "upcoming_hire", hireDate: "2027-01-01" }, today, recordsEdit),
    ).toBe(true);
    // Preboarding started before the first day.
    expect(canCancelHire({ stage: "onboarding", hireDate: "2027-01-11" }, today, payrollEdit)).toBe(
      true,
    );
  });

  it("refuses people who already joined and callers without the hiring permission", () => {
    expect(canCancelHire({ stage: "onboarding", hireDate: today }, today, payrollEdit)).toBe(false);
    expect(canCancelHire({ stage: "active", hireDate: "2027-02-01" }, today, payrollEdit)).toBe(
      false,
    );
    expect(canCancelHire({ stage: "exited", hireDate: "2027-02-01" }, today, payrollEdit)).toBe(
      false,
    );
    for (const access of [
      accessOf({ onboarding: "edit" }),
      accessOf({ offboarding: "edit" }),
      accessOf({ payroll: "view", records: "view" }),
    ]) {
      expect(canCancelHire({ stage: "upcoming_hire", hireDate: "2027-02-01" }, today, access)).toBe(
        false,
      );
    }
  });
});

describe("canReopenHire", () => {
  const recordsEdit = accessOf({ records: "edit" });

  it("PL-04: only a cancelled hire, with payroll or records edit", () => {
    expect(canReopenHire({ stage: "exited", hireCancelled: true }, payrollEdit)).toBe(true);
    expect(canReopenHire({ stage: "exited", hireCancelled: true }, recordsEdit)).toBe(true);
    expect(canReopenHire({ stage: "exited", hireCancelled: false }, payrollEdit)).toBe(false);
    expect(canReopenHire({ stage: "upcoming_hire", hireCancelled: false }, payrollEdit)).toBe(
      false,
    );
    for (const access of [
      accessOf({ onboarding: "edit" }),
      accessOf({ offboarding: "edit" }),
      accessOf({ payroll: "view", records: "view" }),
    ]) {
      expect(canReopenHire({ stage: "exited", hireCancelled: true }, access)).toBe(false);
    }
  });
});
