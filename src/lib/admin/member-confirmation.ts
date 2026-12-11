/**
 * PL-11: member changes in Administración that need a confirmation before they apply: giving
 * or taking full access (owner / admin) and suspending. Leader <-> member changes and
 * reactivations apply at once, as before.
 */
import type { MemberRole } from "./types";

const RANK: Record<MemberRole, number> = { member: 0, leader: 0, admin: 1, owner: 2 };

export type MemberConfirmation =
  | { kind: "promote"; to: "owner" | "admin" }
  | { kind: "demote"; from: "owner" | "admin"; to: MemberRole }
  | { kind: "suspend" };

export function roleChangeConfirmation(
  from: MemberRole,
  to: MemberRole,
): MemberConfirmation | null {
  if (from === to) return null;
  if (RANK[to] > RANK[from]) return { kind: "promote", to: to as "owner" | "admin" };
  if (RANK[to] < RANK[from]) return { kind: "demote", from: from as "owner" | "admin", to };
  return null;
}

export function statusChangeConfirmation(
  status: "active" | "suspended" | string,
): MemberConfirmation | null {
  return status === "active" ? { kind: "suspend" } : null;
}
