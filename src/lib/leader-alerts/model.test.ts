import { describe, expect, it } from "vitest";
import { LEADER_MILESTONES, leaderAlertsDue, toLeaderSettings } from "./model";

describe("leader alerts model", () => {
  it("returns one setting per milestone with defaults for missing rows", () => {
    const settings = toLeaderSettings([
      {
        milestone: "birthday",
        enabled: true,
        lead_days: 3,
        send_hour_local: 10,
        template_id: null,
      },
      { milestone: "three_months", enabled: true, lead_days: 99, send_hour_local: -1 },
    ]);
    expect(settings.map((s) => s.milestone)).toEqual([...LEADER_MILESTONES]);
    expect(settings.find((s) => s.milestone === "birthday")).toEqual({
      milestone: "birthday",
      enabled: true,
      leadDays: 3,
      sendHourLocal: 10,
      templateId: null,
    });
    const three = settings.find((s) => s.milestone === "three_months");
    expect([three?.leadDays, three?.sendHourLocal]).toEqual([0, 9]);
    expect(settings.find((s) => s.milestone === "first_month")?.enabled).toBe(false);
  });
  it("runs four times an hour", () => {
    const due = Array.from({ length: 60 }, (_, m) =>
      leaderAlertsDue(new Date(Date.UTC(2027, 0, 1, 12, m))),
    ).filter(Boolean);
    expect(due).toHaveLength(4);
  });
});
