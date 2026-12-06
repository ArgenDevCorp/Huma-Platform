/** zod inputs of the absence request server functions (the RPCs validate everything again). */
import { z } from "zod";
import { HALF_DAYS } from "@/lib/absences/types";
import { REQUEST_STATUSES } from "./types";

const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const year = z.number().int().min(2000).max(2100);

/** A request as the employee sends it: never an employeeId (the RPC binds auth.uid()). */
export const requestBody = z
  .object({
    typeId: uuid,
    startOn: isoDate,
    endOn: isoDate,
    halfDay: z.enum(HALF_DAYS).default("none"),
    notes: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine((r) => r.endOn >= r.startOn, { message: "range" })
  .refine((r) => r.halfDay !== "both" || r.endOn > r.startOn, { message: "half day" });
export type RequestBody = z.input<typeof requestBody>;

export const overviewInput = z.object({ year });
export const submitInput = z.object({ request: requestBody });
export const updateInput = z.object({
  id: uuid,
  version: z.number().int().min(1),
  request: requestBody,
});
export const previewInput = z.object({ request: requestBody, requestId: uuid.optional() });
export const requestIdInput = z.object({ id: uuid });

export const decideInput = z
  .object({
    id: uuid,
    decision: z.enum(["approve", "reject"]),
    comment: z.string().trim().max(500).optional(),
    version: z.number().int().min(1),
    /** The approver saw the balance would go negative and confirmed (decision 12). */
    confirmOverBalance: z.boolean().optional(),
  })
  .refine((d) => d.decision === "approve" || (d.comment ?? "").length > 0, {
    message: "comment",
  });

export const reassignInput = z.object({ id: uuid, approverEmployeeId: uuid.nullable() });

export const delegationInput = z
  .object({
    delegatorEmployeeId: uuid.optional(),
    delegateEmployeeId: uuid,
    startsOn: isoDate,
    endsOn: isoDate,
  })
  .refine((d) => d.endsOn >= d.startsOn, { message: "range" });

export const candidatesInput = z.object({ query: z.string().trim().min(2).max(60) });

export const teamRangeInput = z
  .object({ from: isoDate, to: isoDate })
  .refine((r) => r.to >= r.from, { message: "range" });

export const hrFiltersInput = z.object({
  status: z.enum(REQUEST_STATUSES).optional(),
  typeId: uuid.optional(),
  departmentId: uuid.optional(),
  employeeId: uuid.optional(),
  /** An employee id or "hr" (HR queue). */
  approver: z.union([uuid, z.literal("hr")]).optional(),
});

export const settingsInput = z
  .object({
    enabled: z.boolean(),
    allowNegativeBalance: z.boolean(),
    vacationWarnings: z.boolean(),
    employeeCancelApproved: z.boolean(),
    emailActions: z.boolean(),
    escalationDays: z.number().int().min(0).max(30),
    hrEmail: z.string().trim().email().max(254).nullable(),
  })
  .partial();

/** Public approval page: 43-char base64url derived token. */
export const ACTION_TOKEN = /^[A-Za-z0-9_-]{43}$/;
export const publicTokenInput = z.object({ token: z.string().max(64) });
export const publicDecideInput = z.object({
  token: z.string().max(64),
  decision: z.enum(["approve", "reject"]),
  comment: z.string().trim().max(500).optional(),
});
