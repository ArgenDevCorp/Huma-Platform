/** B19 part B: informative salary history (never the legal payroll book). */
export const COMPENSATION_PERIODS = ["monthly", "hourly", "annual"] as const;
export type CompensationPeriod = (typeof COMPENSATION_PERIODS)[number];
export const COMPENSATION_REASONS = [
  "hire",
  "raise",
  "promotion",
  "adjustment",
  "correction",
  "other",
] as const;
export type CompensationReason = (typeof COMPENSATION_REASONS)[number];

export type Compensation = {
  id: string;
  /** YYYY-MM-DD */
  effectiveFrom: string;
  /** Canonical decimal ("1500000.00"). */
  amount: string;
  currency: string;
  period: CompensationPeriod;
  reason: CompensationReason;
  recordedAt: string;
  voidedAt: string | null;
};

export type CompensationList = {
  rows: Compensation[];
  hireDate: string;
  exitDate: string | null;
  today: string;
};
