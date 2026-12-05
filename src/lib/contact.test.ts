import { describe, expect, it } from "vitest";
import { buildLeadPayload, contactInput } from "./contact.functions";

const base = {
  form: "hire" as const,
  firstName: "Ana",
  lastName: "Paz",
  email: "ana@empresa.com",
  consent: true as const,
};

describe("contactInput", () => {
  it("requires consent", () => {
    expect(() => contactInput.parse({ ...base, consent: false })).toThrow();
    expect(() => contactInput.parse({ ...base, consent: undefined })).toThrow();
  });

  it("enforces the database limits", () => {
    expect(() => contactInput.parse({ ...base, country: "x".repeat(81) })).toThrow();
    expect(() => contactInput.parse({ ...base, phone: "1".repeat(41) })).toThrow();
    expect(() =>
      contactInput.parse({ ...base, demo: { day: "10/12", slot: "morning" } }),
    ).toThrow();
    expect(() =>
      contactInput.parse({ ...base, demo: { day: "2026-12-10", slot: "evening" } }),
    ).toThrow();
  });
});

describe("buildLeadPayload", () => {
  it("maps a hire request with a demo to form demo with day and slot", () => {
    const payload = buildLeadPayload(
      contactInput.parse({
        ...base,
        source: "LinkedIn",
        contactMethod: "Videollamada",
        demo: { day: "2026-12-10", slot: "afternoon" },
      }),
    );
    expect(payload.form).toBe("demo");
    expect(payload.extra).toEqual({ day: "2026-12-10", slot: "afternoon" });
    expect(payload.fields.consent).toBe(true);
    expect(payload.fields.message).toBe(
      [
        "Formulario: Contratar HUMA",
        "¿Cómo nos conociste?: LinkedIn",
        "¿Cómo preferís que te contactemos?: Videollamada",
      ].join("\n"),
    );
    expect(Object.keys(payload.fields).sort()).toEqual(
      [
        "company",
        "consent",
        "country",
        "email",
        "employees",
        "firstName",
        "lastName",
        "message",
        "phone",
        "plan",
      ].sort(),
    );
  });

  it("maps partners to form contact and ignores a demo", () => {
    const payload = buildLeadPayload(
      contactInput.parse({
        ...base,
        form: "partner",
        contribution: "Catering",
        demo: { day: "2026-12-10", slot: "morning" },
      }),
    );
    expect(payload.form).toBe("contact");
    expect(payload.extra).toEqual({});
    expect(payload.fields.message).toBe("Formulario: Convertirte en Partner\nAporte: Catering");
  });
});
