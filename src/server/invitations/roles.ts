export const MEMBER_ROLES = ["owner", "admin", "leader", "member"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

const RANK: Record<MemberRole, number> = { owner: 3, admin: 2, leader: 1, member: 0 };

/** Whether `actor` may grant `target`: never above its own role, owner only by owners. */
export function canGrantRole(actor: MemberRole, target: MemberRole): boolean {
  if (actor !== "owner" && actor !== "admin") return false;
  if (target === "owner") return actor === "owner";
  return RANK[target] <= RANK[actor];
}
