/**
 * Invitation presets (B9, decision 4): each fills the full module matrix. B15 decision 36:
 * `read_only` does not see payslips (they carry salaries); `hr` edits them.
 * Recruiting access is granted explicitly.
 */
import type { AccessLevel } from "@/lib/people/types";
import { MATRIX_MODULES, type FullPermissionMatrix, type MatrixModule } from "./types";

export const PERMISSION_PRESETS = ["read_only", "hr", "leader", "custom"] as const;
export type PermissionPreset = (typeof PERMISSION_PRESETS)[number];

function fill(level: AccessLevel, overrides: Partial<FullPermissionMatrix> = {}) {
  const base = Object.fromEntries(MATRIX_MODULES.map((m) => [m, level])) as FullPermissionMatrix;
  return { ...base, ...overrides };
}

const HR_EDIT: readonly MatrixModule[] = [
  "onboarding",
  "payroll",
  "records",
  "documents",
  "payslips",
  "offboarding",
  "calendar",
  "absences",
];

export function emptyMatrix(): FullPermissionMatrix {
  return fill("none");
}

/** Matrix for a preset. `custom` starts from `base` (or all `none`). */
export function presetMatrix(
  preset: PermissionPreset,
  base?: FullPermissionMatrix,
): FullPermissionMatrix {
  switch (preset) {
    case "read_only":
      return fill("view", { payslips: "none", recruiting: "none" });
    case "hr":
      return fill("view", {
        ...Object.fromEntries(HR_EDIT.map((m) => [m, "edit" as const])),
        recruiting: "none",
      });
    case "leader":
      return fill("none", { home: "view", calendar: "view", payroll: "view" });
    case "custom":
      return base ? { ...base } : emptyMatrix();
  }
}

/** The named preset that produces exactly `matrix`, or `custom`. */
export function detectPreset(matrix: FullPermissionMatrix): PermissionPreset {
  for (const preset of ["read_only", "hr", "leader"] as const) {
    const candidate = presetMatrix(preset);
    if (MATRIX_MODULES.every((m) => candidate[m] === matrix[m])) return preset;
  }
  return "custom";
}
