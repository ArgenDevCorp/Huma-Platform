import { describe, expect, it } from "vitest";
import { cuilSchema, isValidCbu, isValidCuil, sensitivePatch } from "./schemas";

describe("CUIL check digit (B10: validated before encrypting)", () => {
  it.each(["20-12345678-6", "20123456786", "20-30123456-3"])("accepts %s", (v) => {
    expect(isValidCuil(v)).toBe(true);
  });
  it.each(["20-12345678-3", "2012345678", "20-1234567-8", "abc"])("rejects %s", (v) => {
    expect(isValidCuil(v)).toBe(false);
  });
  it("stores it normalized without hyphens", () => {
    expect(cuilSchema.parse("20-12345678-6")).toBe("20123456786");
    expect(sensitivePatch.parse({ cuil: "20-12345678-6" }).cuil).toBe("20123456786");
  });
});

describe("CBU check digits", () => {
  it("accepts a CBU whose two blocks verify", () => {
    expect(isValidCbu("0170099200000000000017")).toBe(true);
  });
  it.each(["0170099300000000000017", "0170099200000000000018", "1".repeat(22), "123"])(
    "rejects %s",
    (v) => {
      expect(isValidCbu(v)).toBe(false);
      expect(sensitivePatch.safeParse({ bankAccount: v }).success).toBe(false);
    },
  );
});

describe("emergency contacts", () => {
  it("allows at most five", () => {
    const contact = { name: "a", relation: "other", phone: "1" };
    expect(sensitivePatch.safeParse({ emergencyContacts: Array(5).fill(contact) }).success).toBe(
      true,
    );
    expect(sensitivePatch.safeParse({ emergencyContacts: Array(6).fill(contact) }).success).toBe(
      false,
    );
  });
});
