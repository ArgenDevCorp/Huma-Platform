/**
 * Pure fold of the job history (B19 decision 2). The state on D takes, per field, the latest
 * non-voided row with effectiveFrom <= D that includes it (order effectiveFrom, then seq).
 */
import {
  JOB_FIELDS,
  type JobField,
  type JobFieldChange,
  type JobHistoryRow,
  type JobValues,
} from "./types";

function ordered(rows: readonly JobHistoryRow[]): JobHistoryRow[] {
  return rows
    .filter((r) => r.voidedAt === null)
    .sort((a, b) =>
      a.effectiveFrom === b.effectiveFrom
        ? a.seq - b.seq
        : a.effectiveFrom < b.effectiveFrom
          ? -1
          : 1,
    );
}

function emptyValues(fallback?: Partial<JobValues>): JobValues {
  return Object.fromEntries(JOB_FIELDS.map((f) => [f, fallback?.[f] ?? null])) as JobValues;
}

/** State on `on`. Fields without any row fall back to `fallback` (e.g. current values). */
export function jobStateAt(
  rows: readonly JobHistoryRow[],
  on: string,
  fallback?: Partial<JobValues>,
): JobValues {
  const state = emptyValues(fallback);
  for (const row of ordered(rows)) {
    if (row.effectiveFrom > on) break;
    for (const f of row.changedFields) state[f] = row.values[f] ?? null;
  }
  return state;
}

/** Per non-baseline live row, each field with its value before (previous rows) and after. */
export function jobChanges(
  rows: readonly JobHistoryRow[],
): { row: JobHistoryRow; changes: JobFieldChange[] }[] {
  const state = emptyValues();
  const out: { row: JobHistoryRow; changes: JobFieldChange[] }[] = [];
  for (const row of ordered(rows)) {
    if (row.kind !== "baseline") {
      out.push({
        row,
        changes: row.changedFields.map((field) => ({
          field,
          from: state[field],
          to: row.values[field] ?? null,
        })),
      });
    }
    for (const f of row.changedFields) state[f] = row.values[f] ?? null;
  }
  return out;
}

/** Subset of `fields` that has a live row after `on` (a historical entry would not be current). */
export function fieldsWithLaterRow(
  rows: readonly JobHistoryRow[],
  on: string,
  fields: readonly JobField[],
): JobField[] {
  const live = ordered(rows).filter((r) => r.effectiveFrom > on);
  return fields.filter((f) => live.some((r) => r.changedFields.includes(f)));
}
