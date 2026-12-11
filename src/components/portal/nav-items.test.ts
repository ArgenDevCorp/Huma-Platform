import { describe, expect, it } from "vitest";
import { portalNavItems } from "./nav-items";

const t = (k: string, v?: Record<string, string | number>) => (v ? `${k}:${v.count}` : k);

describe("portalNavItems", () => {
  it("shows only home, requests and nothing else for an upcoming hire", () => {
    const items = portalNavItems(
      { taskCount: 0, pendingApprovals: 0, showTeam: false, listed: false },
      t,
    );
    expect(items.map((i) => i.to)).toEqual(["/portal", "/portal/requests"]);
  });

  it("adds tasks, team with the approvals badge and the listed sections", () => {
    const items = portalNavItems(
      { taskCount: 2, pendingApprovals: 3, showTeam: true, listed: true },
      t,
    );
    expect(items.map((i) => i.to)).toEqual([
      "/portal",
      "/portal/tasks",
      "/portal/requests",
      "/portal/team",
      "/portal/directory",
      "/portal/calendar",
      "/portal/news",
    ]);
    expect(items[1]).toMatchObject({ badge: 2, badgeLabel: "portalUx.nav.pendingBadge:2" });
    expect(items[3]).toMatchObject({ badge: 3 });
  });

  it("shows team without a badge when there is nothing to approve", () => {
    const team = portalNavItems(
      { taskCount: 0, pendingApprovals: 0, showTeam: true, listed: true },
      t,
    ).find((i) => i.to === "/portal/team");
    expect(team?.badge).toBeUndefined();
  });
});
