import { describe, expect, it } from "vitest";
import { LEADER_MILESTONES, formatSentAt, leaderAlertsDue, toLeaderSettings } from "./model";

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

describe("formatSentAt", () => {
  it("shows the send time in the organization timezone, across the day boundary", () => {
    expect(formatSentAt("2026-12-06T02:01:00Z", "America/Argentina/Buenos_Aires")).toBe(
      "2026-12-05 23:01",
    );
    expect(formatSentAt("2026-12-05T12:16:00+00:00", "UTC")).toBe("2026-12-05 12:16");
  });
  it("falls back for bad input", () => {
    expect(formatSentAt("nope", "UTC")).toBe("nope");
    expect(formatSentAt("2026-12-05T12:16:00Z", "Not/AZone")).toBe("2026-12-05 12:16");
  });
});

describe("B20 onboarding_check_in milestone", () => {
  it("is a milestone with its catalog key and no days in advance", async () => {
    const m = await import("./model");
    expect(m.LEADER_MILESTONES).toContain("onboarding_check_in");
    expect(m.LEADER_CATALOG_KEY.onboarding_check_in).toBe("leader_onboarding_check_in");
    expect(m.LEADER_EVENT_MILESTONES).toEqual(["onboarding_check_in"]);
  });
  it("has a built-in mail without answers or the word risk", async () => {
    const es = (await import("@/locales/es/leaderAlerts")).default;
    const en = (await import("@/locales/en/leaderAlerts")).default;
    for (const c of [es, en]) {
      const mail = c.mail.onboarding_check_in;
      expect(`${mail.subject} ${mail.body}`).not.toMatch(/riesgo|risk/i);
    }
  });
});
