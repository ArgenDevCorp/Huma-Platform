import { describe, expect, it } from "vitest";
import { rejectAvailability, removableReason } from "./rejection-reasons";

describe("removableReason (ATS-11)", () => {
  it("removes only custom reasons that were never saved", () => {
    expect(removableReason({ code: "custom_2", builtin: false }, ["other", "custom_1"])).toBe(true);
    expect(removableReason({ code: "custom_1", builtin: false }, ["other", "custom_1"])).toBe(
      false,
    );
    expect(removableReason({ code: "other", builtin: true }, [])).toBe(false);
  });
});

describe("rejectAvailability (ATS-12)", () => {
  it("keeps Rechazar while the reasons load or fail", () => {
    expect(rejectAvailability("pending", 0)).toBe("loading");
    expect(rejectAvailability("error", 0)).toBe("error");
  });
  it("is ready with active reasons", () => {
    expect(rejectAvailability("success", 3)).toBe("ready");
  });
  it("says none is active when the company has no active reason", () => {
    expect(rejectAvailability("success", 0)).toBe("none");
  });
});
