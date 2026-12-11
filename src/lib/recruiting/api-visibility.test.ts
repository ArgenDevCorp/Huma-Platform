import { describe, expect, it } from "vitest";
import { recruitingApiVisible } from "@/lib/recruiting/api-visibility";

const credential = (revokedAt: string | null) => ({ revokedAt });

describe("recruitingApiVisible", () => {
  it("hides the block while loading, on no data and with the pilot off", () => {
    expect(recruitingApiVisible(undefined)).toBe(false);
    expect(recruitingApiVisible(null)).toBe(false);
    expect(recruitingApiVisible({ pilotEnabled: false, deployed: true, credentials: [] })).toBe(
      false,
    );
  });

  it("shows it where the deployment serves the API", () => {
    expect(recruitingApiVisible({ pilotEnabled: true, deployed: true, credentials: [] })).toBe(
      true,
    );
  });

  it("hides it where the API is not served (staging, production) unless credentials remain", () => {
    expect(recruitingApiVisible({ pilotEnabled: true, deployed: false, credentials: [] })).toBe(
      false,
    );
    expect(
      recruitingApiVisible({
        pilotEnabled: true,
        deployed: false,
        credentials: [credential("2026-01-01T00:00:00Z")],
      }),
    ).toBe(false);
    expect(
      recruitingApiVisible({
        pilotEnabled: true,
        deployed: false,
        credentials: [credential(null)],
      }),
    ).toBe(true);
  });
});
