/**
 * zod schemas of the coverage server functions (inputs) and of the RPC payloads (B18). The RPCs
 * validate every input again.
 */
import { z } from "zod";
import { HALF_DAYS } from "@/lib/absences/types";
import { COVERAGE_BLACKOUT_MODES, COVERAGE_GROUP_KINDS } from "./types";

const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Max days per grid call (decision 7); the RPC checks it again. */
export const COVERAGE_MAX_GRID_DAYS = 62;
/** Max cells (groups x days) per grid call; above it the RPC answers `tooLarge`. */
export const COVERAGE_MAX_CELLS = 6000;
/** Max days per self-service notice call (the RPC checks it again; longer requests get none). */
export const COVERAGE_NOTICE_MAX_DAYS = 62;

export function dayDiff(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

export const coverageGridInput = z
  .object({
    from: isoDate,
    to: isoDate,
    kind: z.enum(COVERAGE_GROUP_KINDS).default("department"),
    departmentId: uuid.optional(),
    locationId: uuid.optional(),
  })
  .refine((v) => v.to >= v.from && dayDiff(v.from, v.to) < COVERAGE_MAX_GRID_DAYS, {
    message: "range",
  });

export const coverageDayInput = z.object({
  day: isoDate,
  kind: z.enum(COVERAGE_GROUP_KINDS),
  groupId: uuid,
});

export const coverageCheckInput = z
  .object({
    employeeId: uuid,
    startOn: isoDate,
    endOn: isoDate,
    halfDay: z.enum(HALF_DAYS).default("none"),
    typeId: uuid.nullable().default(null),
    excludeAbsenceId: uuid.nullable().default(null),
  })
  .refine((v) => v.endOn >= v.startOn && dayDiff(v.startOn, v.endOn) <= 366, {
    message: "range",
  });

export const coverageRuleInput = z
  .object({
    minAvailablePct: z.number().int().min(1).max(100).nullable(),
    minAvailableCount: z.number().int().min(1).max(1000).nullable(),
    weekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7),
    enabled: z.boolean(),
    note: z.string().trim().max(200).nullable(),
  })
  .refine((r) => r.minAvailablePct !== null || r.minAvailableCount !== null, {
    message: "threshold",
  });
export type CoverageRuleInput = z.input<typeof coverageRuleInput>;

export const saveCoverageRuleInput = z.object({ departmentId: uuid, rule: coverageRuleInput });
export const deleteCoverageRuleInput = z.object({ departmentId: uuid });

export const coverageBlackoutInput = z
  .object({
    name: z.string().trim().min(1).max(120),
    note: z.string().trim().max(500).nullable(),
    startOn: isoDate,
    endOn: isoDate,
    mode: z.enum(COVERAGE_BLACKOUT_MODES),
    departmentIds: z.array(uuid).max(100),
  })
  .refine((b) => b.endOn >= b.startOn && dayDiff(b.startOn, b.endOn) <= 30, {
    message: "range",
  });
export type CoverageBlackoutInput = z.input<typeof coverageBlackoutInput>;

export const saveCoverageBlackoutInput = z.object({
  id: uuid.nullable(),
  blackout: coverageBlackoutInput,
});
export const deleteCoverageBlackoutInput = z.object({ id: uuid });
export const listCoverageBlackoutsInput = z
  .object({ from: isoDate.optional(), to: isoDate.optional() })
  .default({});

/** Top-level structure of `coverage_by_day` (cells are checked on the client, decision 7). */
export const coverageGridPayload = z
  .object({
    from: isoDate,
    to: isoDate,
    kind: z.enum(COVERAGE_GROUP_KINDS),
    tooLarge: z.boolean(),
    cellCount: z.number().int().min(0),
    groups: z.array(
      z.object({
        id: uuid,
        name: z.string().nullable(),
        ruleId: uuid.nullable(),
        cells: z.array(z.unknown()),
      }),
    ),
  })
  .refine((g) => {
    const len = dayDiff(g.from, g.to) + 1;
    return g.groups.every((x) => x.cells.length === len);
  });

const num = z.number().nullable();
const nonWorking = z.enum(["rest", "holiday"]).nullable();

export const coverageImpactPayload = z.object({
  departmentId: uuid,
  departmentName: z.string().nullable(),
  rule: z
    .object({
      minAvailablePct: num,
      minAvailableCount: num,
      weekdays: z.array(z.number().int()),
      enabled: z.boolean(),
    })
    .nullable(),
  days: z.array(
    z.object({
      day: isoDate,
      scheduled: num,
      before: num,
      after: num,
      pctBefore: num,
      pctAfter: num,
      pending: z.number(),
      nonWorking,
      own: z.enum(["working", "rest", "holiday", "not_started", "not_planned", "already_absent"]),
      ruleApplies: z.boolean(),
      breach: z.enum(["caused", "worsened"]).nullable(),
    }),
  ),
  causedDays: z.number().int(),
  worsenedDays: z.number().int(),
  team: z
    .object({
      managerId: uuid,
      managerName: z.string(),
      days: z.array(z.object({ day: isoDate, scheduled: num, before: num, after: num })),
    })
    .nullable(),
  blackouts: z.array(
    z.object({
      id: uuid,
      name: z.string(),
      startOn: isoDate,
      endOn: isoDate,
      mode: z.enum(COVERAGE_BLACKOUT_MODES),
      blocksThisType: z.boolean(),
    }),
  ),
  blocked: z.boolean(),
});

/** Coverage of one pending B14 request (T6b): everything else comes from the request. */
export const requestCoverageInput = z.object({ id: uuid });

/** Self-service notice while asking (T6b); the employee comes from the portal session. */
export const coverageNoticeInput = z
  .object({
    typeId: uuid,
    startOn: isoDate,
    endOn: isoDate,
    halfDay: z.enum(HALF_DAYS).default("none"),
  })
  .refine((v) => v.endOn >= v.startOn && dayDiff(v.startOn, v.endOn) < COVERAGE_NOTICE_MAX_DAYS);

/** Notice payload: key-date names and two flags, never numbers nor names (decision 23). */
export const coverageNoticePayload = z.object({
  blackouts: z.array(
    z.object({
      name: z.string(),
      startOn: isoDate,
      endOn: isoDate,
      mode: z.enum(COVERAGE_BLACKOUT_MODES),
    }),
  ),
  belowMinimum: z.boolean(),
  blocked: z.boolean(),
});
