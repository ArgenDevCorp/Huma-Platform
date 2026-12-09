import { describe, expect, it } from "vitest";
import { careersPath, postingPath, postingVisibility } from "./public-links";

const on = { publicCareersEnabled: true };
const now = Date.parse("2026-12-09T12:00:00Z");

describe("postingVisibility", () => {
  it("is public only when published, open, not expired and the portal is on", () => {
    expect(postingVisibility(on, { published: true, closesAt: null }, "open", now)).toBe("public");
  });
  it("explains why it is not public", () => {
    expect(postingVisibility(on, undefined, "open", now)).toBe("not_published");
    expect(postingVisibility(on, { published: false, closesAt: null }, "open", now)).toBe(
      "not_published",
    );
    expect(postingVisibility(on, { published: true, closesAt: null }, "paused", now)).toBe(
      "not_open",
    );
    expect(
      postingVisibility(on, { published: true, closesAt: "2026-12-01T00:00:00Z" }, "open", now),
    ).toBe("expired");
    expect(
      postingVisibility(
        { publicCareersEnabled: false },
        { published: true, closesAt: null },
        "open",
        now,
      ),
    ).toBe("portal_off");
  });
  it("builds the careers paths", () => {
    expect(careersPath("acme")).toBe("/careers/acme");
    expect(postingPath("acme", "analista")).toBe("/careers/acme/analista");
  });
});
