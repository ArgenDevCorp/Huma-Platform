import { describe, expect, it } from "vitest";
import { APP_MODULES, type AppModule, type ModuleAccess } from "./types";
import { lifecycleActionFor } from "./lifecycle-actions";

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
});
