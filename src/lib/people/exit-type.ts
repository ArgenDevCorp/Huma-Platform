import type { ExitType } from "./types";

/** Exit type when only the free-text reason is known (moved from the legacy payroll model). */
export function inferExitType(reason: string): ExitType {
  return /desempeño|reestructuraci|fin de|despido/i.test(reason) ? "termination" : "resignation";
}
