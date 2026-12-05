import { describe, expect, it } from "vitest";
import { EMAIL_TEMPLATE_CATALOG } from "./catalog";
import { mapTemplateDbError } from "./errors";
import { adoptedBody, splitTemplates, toHistoryRow } from "./service";
import { unsendableVariables } from "@/lib/email-templates/variables";

describe("catalog", () => {
  it("has the 14 originals and 3 HUMA models with valid keys", () => {
    expect(EMAIL_TEMPLATE_CATALOG).toHaveLength(17);
    expect(EMAIL_TEMPLATE_CATALOG.filter((t) => t.huma)).toHaveLength(3);
    const keys = EMAIL_TEMPLATE_CATALOG.map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const t of EMAIL_TEMPLATE_CATALOG) {
      expect(t.key).toMatch(/^[a-z0-9_.-]{1,64}$/);
      // copy_email_template stores kind 'huma' only for keys starting with huma. / huma_
      expect(/^huma[._]/.test(t.key)).toBe(t.huma);
      expect(t.name.length).toBeLessThanOrEqual(120);
      expect(t.subject).not.toMatch(/[\r\n]/);
    }
  });

  it("replaces the HR signature with a variable the server fills", () => {
    const birthday = EMAIL_TEMPLATE_CATALOG.find((t) => t.key === "birthday")!;
    const body = adoptedBody(birthday);
    expect(body).not.toContain("firma_rrhh");
    expect(body).toContain("Equipo de Personas · {{empresa}}");
    expect(unsendableVariables(birthday.subject, body)).toEqual([]);
  });
});

describe("splitTemplates", () => {
  it("hides catalog entries the company copied, even archived ones", () => {
    const { templates, catalog } = splitTemplates([
      { id: "a", source_key: "birthday", name: "B", subject: "s", body: "b", kind: "original" },
      { id: "b", source_key: "welcome", name: "W", subject: "s", body: "b", archived_at: "x" },
    ]);
    expect(templates.map((t) => t.id)).toEqual(["a"]);
    expect(catalog.some((c) => c.key === "birthday" || c.key === "welcome")).toBe(false);
    expect(catalog).toHaveLength(15);
  });
});

describe("mapTemplateDbError", () => {
  it("maps RPC errors", () => {
    expect(mapTemplateDbError({ code: "42501" })).toBe("forbidden");
    expect(mapTemplateDbError({ code: "P0002" })).toBe("not_found");
    expect(mapTemplateDbError({ code: "P0001", message: "email_quota_exceeded" })).toBe(
      "quota_exceeded",
    );
    expect(mapTemplateDbError({ code: "22023" })).toBe("invalid");
    expect(mapTemplateDbError({ code: "XX000" })).toBe("failed");
  });
});

describe("toHistoryRow", () => {
  it("normalizes unknown values", () => {
    const row = toHistoryRow({ id: "1", status: "weird", recipient_type: "system", attempts: 2 });
    expect(row.status).toBe("failed");
    expect(row.recipientType).toBe("system");
    expect(row.suppressed).toBe(false);
  });
});
