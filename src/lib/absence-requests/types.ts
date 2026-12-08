/** Absence request DTOs (B14 part B). Shared by the portal, the HR screens and the public page. */
import type { HalfDay } from "@/lib/absences/vacation-balance";
import type { VacationWarning } from "@/lib/labor-agreements/rules";
import type { DayUnit } from "@/lib/labor-agreements/types";

export const REQUEST_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "withdrawn",
  "cancelled",
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export type RequestKind = "request" | "notice";
export type SelfService = "hr_only" | "request" | "notice";
export type DecisionVia = "portal" | "email" | "hr_override" | "auto";
export type AssignmentReason =
  | "manager"
  | "delegate"
  | "skip_absent"
  | "skip_unreachable"
  | "escalated"
  | "hr_queue"
  | "reassigned"
  | "resubmitted";

export type RequestBalance = {
  year: number;
  unit: DayUnit;
  entitlement: number;
  used: number;
  carriedIn: number;
  /** Ledger balance of the period (approved absences only). */
  balance: number;
  /** Days of pending requests of types that count against the balance. */
  pending: number;
  /** balance − pending (decision 12). */
  available: number;
};

export type RequestPreview = {
  /** Days of the request in the unit of its start year's period (min_request_days check). */
  days: number;
  /** Days it takes from the balance (ledger imputations; may land in an older period). */
  balanceDays: number;
  unit: DayUnit;
  warnings: VacationWarning[];
  balance: RequestBalance | null;
  availableAfter: number | null;
  exceeds: boolean;
};

export type PortalRequestType = {
  id: string;
  key: string | null;
  name: string;
  color: string;
  selfService: SelfService;
  countsAgainstBalance: boolean;
  requiresProof: boolean;
  minNoticeDays: number;
  minRequestDays: number;
};

export type MyRequest = {
  id: string;
  typeId: string;
  kind: RequestKind;
  status: RequestStatus;
  startOn: string;
  endOn: string;
  halfDay: HalfDay;
  notes: string | null;
  hasProof: boolean;
  version: number;
  submittedAt: string;
  decidedAt: string | null;
  decisionComment: string | null;
  decisionVia: DecisionVia | null;
  cancelledAt: string | null;
  hrQueue: boolean;
  approverName: string | null;
};

export type PortalSettings = {
  enabled: boolean;
  allowNegativeBalance: boolean;
  vacationWarnings: boolean;
  employeeCancelApproved: boolean;
  portalProofs: boolean;
};

export type PortalOverview = {
  today: string;
  year: number;
  settings: PortalSettings;
  employee: {
    id: string;
    stage: string;
    hireDate: string;
    exitDate: string | null;
    hasManager: boolean;
  };
  canRequest: boolean;
  types: PortalRequestType[];
  requests: MyRequest[];
  upcoming: {
    id: string;
    typeId: string;
    startOn: string;
    endOn: string;
    halfDay: HalfDay;
    requestId: string | null;
  }[];
  /** null when it cannot be computed (upcoming hire, period before the ledger start). */
  balance: RequestBalance | null;
};

export type ApprovalItem = {
  requestId: string;
  assignmentId: string;
  employeeId: string;
  employeeName: string;
  position: string | null;
  kind: RequestKind;
  typeName: string | null;
  typeKey: string | null;
  startOn: string;
  endOn: string;
  halfDay: HalfDay;
  hasNotes: boolean;
  version: number;
  reason: AssignmentReason;
  onBehalfOfName: string | null;
  assignedAt: string;
  submittedAt: string;
};

export type TeamRow = {
  name: string;
  startOn: string;
  endOn: string;
  status: "absent" | "pending";
};

export type RequestContext = {
  request: {
    id: string;
    employeeId: string;
    employeeName: string;
    position: string | null;
    department: string | null;
    hireDate: string;
    kind: RequestKind;
    status: RequestStatus;
    typeId: string | null;
    typeName: string | null;
    typeKey: string | null;
    countsAgainstBalance: boolean | null;
    minRequestDays: number | null;
    startOn: string;
    endOn: string;
    halfDay: HalfDay;
    notes: string | null;
    hasProof: boolean;
    version: number;
    submittedAt: string;
    decidedAt: string | null;
    decisionVia: DecisionVia | null;
    decisionComment: string | null;
    decidedByRecentAccount: boolean;
    decidedByName: string | null;
    cancelledAt: string | null;
  };
  assignment: {
    id: string;
    reason: AssignmentReason;
    approverEmployeeId: string | null;
    approverName: string | null;
    onBehalfOfName: string | null;
    escalationLevel: number;
    assignedAt: string;
  } | null;
  history:
    | {
        id: string;
        reason: AssignmentReason;
        approverName: string | null;
        onBehalfOfName: string | null;
        escalationLevel: number;
        assignedAt: string;
        endedAt: string | null;
        notifiedAt: string | null;
      }[]
    | null;
  team: TeamRow[];
  canDecideAsApprover: boolean;
  canOverride: boolean;
  preview: RequestPreview | null;
};

export type Delegation = {
  id: string;
  delegatorEmployeeId: string;
  delegatorName: string;
  delegateEmployeeId: string;
  delegateName: string;
  startsOn: string;
  endsOn: string;
  mine: boolean;
};

export type TeamAbsence = {
  employeeId: string;
  employeeName: string;
  startOn: string;
  endOn: string;
  halfDay: HalfDay;
  status: "approved" | "pending";
};

export type HrRequestRow = {
  id: string;
  employeeId: string;
  employeeName: string;
  departmentName: string | null;
  typeId: string;
  typeName: string;
  typeKey: string | null;
  kind: RequestKind;
  status: RequestStatus;
  startOn: string;
  endOn: string;
  halfDay: HalfDay;
  hasNotes: boolean;
  hasProof: boolean;
  version: number;
  submittedAt: string;
  decidedAt: string | null;
  decisionVia: DecisionVia | null;
  decidedByRecentAccount: boolean;
  hrQueue: boolean;
  approverEmployeeId: string | null;
  approverName: string | null;
  escalationLevel: number | null;
};

export type HrRequestsPage = { hrQueue: number; items: HrRequestRow[] };

export type AbsenceRequestSettings = {
  enabled: boolean;
  allowNegativeBalance: boolean;
  vacationWarnings: boolean;
  employeeCancelApproved: boolean;
  portalProofs: boolean;
  emailActions: boolean;
  escalationDays: number;
  hrEmail: string | null;
};

/** Public approval page (`/r/$token`). Every invalid case is the same `invalid`. */
export type PublicActionView =
  | { status: "invalid" }
  | { status: "rate_limited" }
  | {
      status: "ok";
      org: { name: string; logoUrl: string | null; locale: "es" | "en" };
      today: string;
      request: {
        employeeName: string;
        position: string | null;
        kind: RequestKind;
        typeName: string | null;
        startOn: string;
        endOn: string;
        halfDay: HalfDay;
        hasNotes: boolean;
        hasProof: boolean;
        minRequestDays: number | null;
      };
      onBehalfOfName: string | null;
      team: TeamRow[];
      preview: RequestPreview | null;
    };

export type PublicDecisionResult =
  | { status: "ok"; decision: "approved" | "rejected" }
  | { status: "invalid" }
  | { status: "rate_limited" }
  | { status: "invalid_input" }
  | { status: "conflict"; code: "absence_overlap" | "self_approval" | "other" };
