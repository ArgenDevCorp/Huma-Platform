/**
 * Team coverage DTOs (B18, docs/B18-DESIGN.md). Aggregates never carry the absence type; the
 * day detail carries it only for absences:view (null otherwise).
 */
import type { HalfDay } from "@/lib/absences/types";

export type CoverageGroupKind = "department" | "manager";
export const COVERAGE_GROUP_KINDS = ["department", "manager"] as const;

export type CoverageBlackoutMode = "warn" | "block_requests";
export const COVERAGE_BLACKOUT_MODES = ["warn", "block_requests"] as const;

export type CoverageNonWorking = "rest" | "holiday" | null;

/**
 * Compact cell of `coverage_by_day`, in this order: planned, scheduled, holidayOff, notStarted,
 * absent, pending, available, pct (null if non-working), nonWorking, ruleApplies, breached.
 */
export type CoverageCellTuple = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number | null,
  CoverageNonWorking,
  boolean,
  boolean,
];

export type CoverageCell = {
  day: string;
  planned: number;
  scheduled: number;
  holidayOff: number;
  notStarted: number;
  absent: number;
  pending: number;
  available: number;
  pct: number | null;
  nonWorking: CoverageNonWorking;
  ruleApplies: boolean;
  breached: boolean;
};

export type CoverageRule = {
  id: string;
  departmentId: string;
  departmentName: string;
  minAvailablePct: number | null;
  minAvailableCount: number | null;
  weekdays: number[];
  enabled: boolean;
  note: string | null;
  /** Current headcount (only in the settings list; null in the grid). */
  headcount: number | null;
};

export type CoverageDepartmentRow = {
  departmentId: string;
  departmentName: string;
  archived: boolean;
  headcount: number;
  rule: CoverageRule | null;
};

export type CoverageBlackout = {
  id: string;
  name: string;
  note: string | null;
  startOn: string;
  endOn: string;
  mode: CoverageBlackoutMode;
  appliesToAll: boolean;
  departmentIds: string[];
};

export type CoverageGroup = {
  id: string;
  name: string;
  rule: CoverageRule | null;
  cells: (CoverageCellTuple | null)[];
};

export type CoverageGrid = {
  from: string;
  to: string;
  kind: CoverageGroupKind;
  tooLarge: boolean;
  cellCount: number;
  groups: CoverageGroup[];
  blackouts: CoverageBlackout[];
};

export type CoverageOwnStatus =
  | "working"
  | "rest"
  | "holiday"
  | "not_started"
  | "not_planned"
  | "already_absent";

export type CoverageImpactDay = {
  day: string;
  scheduled: number | null;
  before: number | null;
  after: number | null;
  pctBefore: number | null;
  pctAfter: number | null;
  pending: number;
  nonWorking: CoverageNonWorking;
  own: CoverageOwnStatus;
  ruleApplies: boolean;
  breach: "caused" | "worsened" | null;
};

export type CoverageImpact = {
  departmentId: string;
  departmentName: string | null;
  rule: {
    minAvailablePct: number | null;
    minAvailableCount: number | null;
    weekdays: number[];
    enabled: boolean;
  } | null;
  days: CoverageImpactDay[];
  causedDays: number;
  worsenedDays: number;
  team: {
    managerId: string;
    managerName: string;
    days: {
      day: string;
      scheduled: number | null;
      before: number | null;
      after: number | null;
    }[];
  } | null;
  blackouts: {
    id: string;
    name: string;
    startOn: string;
    endOn: string;
    mode: CoverageBlackoutMode;
    blocksThisType: boolean;
  }[];
  blocked: boolean;
};

export type CoverageDayStatus = "absent" | "half_absent" | "holiday" | "not_started";

export type CoverageDayPerson = {
  employeeId: string;
  employeeName: string;
  status: CoverageDayStatus;
  hireDate: string | null;
  type: { key: string | null; name: string; color: string } | null;
};

export type CoverageCheckInput = {
  employeeId: string;
  startOn: string;
  endOn: string;
  halfDay: HalfDay;
  typeId: string | null;
  excludeAbsenceId: string | null;
};

/** Self-service notice (B14 portal, T6b). */
export type CoverageNotice = {
  blackouts: { name: string; startOn: string; endOn: string; mode: CoverageBlackoutMode }[];
  belowMinimum: boolean;
  blocked: boolean;
};
