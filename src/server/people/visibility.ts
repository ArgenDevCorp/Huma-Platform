/**
 * B22 visibility matrix applied on the server (decisions 11 and 13). The matrix itself is the
 * pure `peopleVisibility` of src/lib/people/visibility.ts.
 */
import type { PeopleQuery } from "@/lib/people/schemas";
import type { RosterRow } from "@/lib/people/types";
import type { PeopleVisibility } from "@/lib/people/visibility";
import { PeopleError } from "./context";

export { peopleVisibility, type PeopleVisibility } from "@/lib/people/visibility";

/** Clears the exit details the caller may not read; nothing else changes. */
export function redactRosterRow(
  row: RosterRow,
  v: Pick<PeopleVisibility, "exitDetails">,
): RosterRow {
  if (v.exitDetails) return row;
  return { ...row, exitType: null, exitReason: null, rehireEligible: null, exitStatus: null };
}

const EXIT_SORT_KEYS = new Set(["exitType", "reason", "rehireable"]);

/** Filtering or sorting by hidden exit details would let the caller infer them: 403. */
export function assertPeopleQueryAllowed(
  input: Pick<PeopleQuery, "filters" | "sort">,
  v: Pick<PeopleVisibility, "exitDetails">,
): void {
  if (v.exitDetails) return;
  if (input.filters.exitType || input.filters.reason || EXIT_SORT_KEYS.has(input.sort.key)) {
    throw new PeopleError("forbidden");
  }
}
