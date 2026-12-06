import { describe, expect, it } from "vitest";
import { toResponses, toSettings, toStatusList } from "./service";

describe("onboarding pulse mappers", () => {
  it("returns defaults (off) without a row", () => {
    const s = toSettings(null);
    expect(s.exists).toBe(false);
    expect(s.enabled).toBe(false);
    expect(s.newHireOffsets).toEqual([7, 30, 90]);
    expect(s.managerOffsets).toEqual([]);
  });

  it("maps a settings row", () => {
    const s = toSettings({
      enabled: true,
      enabled_at: "2027-01-01T00:00:00Z",
      new_hire_offsets: [7, 30],
      buddy_offsets: [],
      manager_offsets: [30],
      send_hour_local: 11,
      reminder_after_days: 0,
      window_days: 120,
      overdue_escalation_days: 0,
      digest_enabled: true,
      digest_hour_local: 8,
      updated_at: null,
    });
    expect(s).toMatchObject({
      exists: true,
      enabled: true,
      managerOffsets: [30],
      sendHourLocal: 11,
    });
  });

  it("drops pulses with unknown statuses", () => {
    const list = toStatusList([
      {
        employeeId: "e1",
        pulses: [
          { audience: "new_hire", stage: "first_week", status: "sent", offsetDays: 7 },
          { audience: "new_hire", stage: "first_week", status: "weird", offsetDays: 7 },
        ],
      },
    ]);
    expect(list[0].pulses).toHaveLength(1);
  });

  it("keeps only primitive answers", () => {
    const r = toResponses([
      {
        responseId: "r",
        audience: "new_hire",
        stage: "first_week",
        answers: { nh_help: true, nh_setup: 2, nh_comment: "hola", bad: { x: 1 } },
        questions: [{ id: "nh_help", type: "yes_no", text: "?", required: true }],
        attentionReasons: ["help_requested", 3],
      },
    ]);
    expect(r[0].answers).toEqual({ nh_help: true, nh_setup: 2, nh_comment: "hola" });
    expect(r[0].attentionReasons).toEqual(["help_requested"]);
  });
});
