import { describe, expect, it } from "vitest";
import {
  compactMatrix,
  mapCatalog,
  mapOrgMember,
  mapOrganizationSettings,
  permissionRows,
  toFullMatrix,
} from "./mapping";
import { detectPreset, emptyMatrix, presetMatrix } from "./permission-presets";
import {
  organizationSettingsPatch,
  permissionMatrix,
  setMemberPermissionsInput,
  validCuit,
} from "./schemas";
import { MATRIX_MODULES, adminErrorCode } from "./types";

describe("permission presets", () => {
  it("read only excludes payslips and recruiting", () => {
    const m = presetMatrix("read_only");
    expect(Object.keys(m)).toEqual([...MATRIX_MODULES]);
    expect(m.payslips).toBe("none");
    expect(m.recruiting).toBe("none");
    const visible = MATRIX_MODULES.filter((k) => k !== "payslips" && k !== "recruiting");
    expect(visible.every((k) => m[k] === "view")).toBe(true);
  });
  it("hr edits the people modules and views the rest", () => {
    expect(presetMatrix("hr")).toEqual({
      home: "view",
      onboarding: "edit",
      payroll: "edit",
      records: "edit",
      documents: "edit",
      payslips: "edit",
      offboarding: "edit",
      calendar: "edit",
      analytics: "view",
      surveys: "view",
      templates: "view",
      absences: "edit",
      recruiting: "none",
    });
  });
  it("leader views home, calendar and payroll only", () => {
    const m = presetMatrix("leader");
    expect(MATRIX_MODULES.filter((k) => m[k] !== "none")).toEqual(["home", "payroll", "calendar"]);
    expect(m.home).toBe("view");
    expect(m.payroll).toBe("view");
  });
  it("custom copies the base or starts empty", () => {
    expect(presetMatrix("custom")).toEqual(emptyMatrix());
    const base = { ...emptyMatrix(), records: "edit" as const };
    const copy = presetMatrix("custom", base);
    expect(copy).toEqual(base);
    expect(copy).not.toBe(base);
  });
  it("detects the preset of a matrix", () => {
    expect(detectPreset(presetMatrix("hr"))).toBe("hr");
    expect(detectPreset(presetMatrix("leader"))).toBe("leader");
    expect(detectPreset({ ...presetMatrix("leader"), surveys: "view" })).toBe("custom");
    expect(presetMatrix("leader").payslips).toBe("none");
    // A member saved with the old hr preset (no payslips) now shows as custom.
    expect(detectPreset({ ...presetMatrix("hr"), payslips: "none" })).toBe("custom");
  });
});

describe("matrix mapping", () => {
  it("preserves a legacy matrix and defaults recruiting to none", () => {
    const legacy = { home: "view", records: "edit" };
    expect(permissionMatrix.parse(legacy)).toEqual(legacy);
    expect(compactMatrix(toFullMatrix(legacy))).toEqual(legacy);
    expect(toFullMatrix(legacy).recruiting).toBe("none");
  });

  it.each(["none", "view", "edit"] as const)("round-trips recruiting:%s", (level) => {
    const matrix = permissionMatrix.parse({ recruiting: level });
    expect(toFullMatrix(compactMatrix(matrix)).recruiting).toBe(level);
  });
  it("fills missing modules with none and drops unknown keys and levels", () => {
    const m = toFullMatrix({ home: "view", admin: "edit", payroll: "owner", records: "edit" });
    expect(m.home).toBe("view");
    expect(m.records).toBe("edit");
    expect(m.payroll).toBe("none");
    expect("admin" in m).toBe(false);
    expect(toFullMatrix(null)).toEqual(emptyMatrix());
    expect(toFullMatrix(["view"])).toEqual(emptyMatrix());
  });
  it("compacts by omitting none", () => {
    expect(compactMatrix({ home: "view", payroll: "none", records: "edit" })).toEqual({
      home: "view",
      records: "edit",
    });
  });
  it("builds permission rows only for leader/member", () => {
    expect(permissionRows("m1", "member", { home: "view", calendar: "none" })).toEqual([
      { membership_id: "m1", module: "home", access: "view" },
    ]);
    expect(permissionRows("m1", "admin", { home: "view" })).toEqual([]);
    expect(permissionRows("m1", "owner", { home: "view" })).toEqual([]);
    expect(permissionRows("m1", "leader", { settings: "edit" })).toEqual([]);
  });
  it("maps list_org_members rows", () => {
    const base = {
      membership_id: "m1",
      user_id: "u1",
      status: "active",
      first_name: "Ana",
      last_name: null,
      email: "ana@test.local",
    };
    const member = mapOrgMember({ ...base, role: "member", permissions: { home: "view" } }, "u1");
    expect(member.isSelf).toBe(true);
    expect(member.permissions?.home).toBe("view");
    expect(member.permissions?.payroll).toBe("none");
    const admin = mapOrgMember({ ...base, role: "admin", permissions: {} }, "u2");
    expect(admin.permissions).toBeNull();
    expect(admin.isSelf).toBe(false);
    expect(mapOrgMember({ ...base, role: "leader", status: "suspended" }, "x").status).toBe(
      "suspended",
    );
  });
});

describe("organization settings mapping", () => {
  const row = {
    id: "o1",
    name: "Acme SA",
    display_name: null,
    legal_name: "Acme Sociedad Anónima",
    tax_id: "30712345671",
    country_code: "AR",
    default_locale: "en",
    logo_path: "o1/logo-x.png",
    reply_to_email: "rrhh@acme.test",
    timezone: "America/Montevideo",
  };
  it("falls back to name and hides fiscal data from non-admins", () => {
    const s = mapOrganizationSettings(row, "https://x/logo.png", false);
    expect(s.displayName).toBe("Acme SA");
    expect(s.customDisplayName).toBeNull();
    expect(s.fiscal).toBeNull();
    expect(s.defaultLocale).toBe("en");
    expect(s.timezone).toBe("America/Montevideo");
    expect(JSON.stringify(s)).not.toContain("30712345671");
    expect(JSON.stringify(s)).not.toContain("logo_path");
  });
  it("returns fiscal data to admins and prefers display_name", () => {
    const s = mapOrganizationSettings({ ...row, display_name: "Acme" }, null, true);
    expect(s.displayName).toBe("Acme");
    expect(s.fiscal).toEqual({
      legalName: "Acme Sociedad Anónima",
      taxId: "30712345671",
      countryCode: "AR",
      replyToEmail: "rrhh@acme.test",
    });
  });
});

describe("catalog mapping", () => {
  it("derives archived from archived_at", () => {
    expect(
      mapCatalog(
        [
          { id: "d1", name: "IT", archived_at: null },
          { id: "d2", name: "Old", archived_at: "2026-12-01T00:00:00Z" },
        ],
        [{ id: "l1", country: "AR", city: "CABA", archived_at: null }],
      ),
    ).toEqual({
      departments: [
        { id: "d1", name: "IT", archived: false },
        { id: "d2", name: "Old", archived: true },
      ],
      locations: [{ id: "l1", country: "AR", city: "CABA", archived: false }],
    });
  });
});

describe("schemas", () => {
  it("rejects admin/settings and invalid levels in a matrix", () => {
    expect(permissionMatrix.safeParse({ home: "view" }).success).toBe(true);
    expect(permissionMatrix.safeParse({ admin: "view" }).success).toBe(false);
    expect(permissionMatrix.safeParse({ settings: "edit" }).success).toBe(false);
    expect(permissionMatrix.safeParse({ home: "owner" }).success).toBe(false);
    expect(
      setMemberPermissionsInput.safeParse({ membershipId: "x", permissions: {} }).success,
    ).toBe(false);
  });
  it("normalizes the settings patch", () => {
    const p = organizationSettingsPatch.parse({
      taxId: "30-71234567-1",
      countryCode: "ar",
      replyToEmail: " RRHH@Acme.test ",
      legalName: "  ",
    });
    expect(p).toEqual({
      taxId: "30712345671",
      countryCode: "AR",
      replyToEmail: "rrhh@acme.test",
      legalName: null,
    });
  });
  it("rejects bad CUITs, unknown keys and empty patches", () => {
    expect(organizationSettingsPatch.safeParse({ taxId: "123" }).success).toBe(false);
    expect(organizationSettingsPatch.safeParse({ taxId: "30712345678" }).success).toBe(false);
    expect(validCuit("20123456786")).toBe(true);
    expect(organizationSettingsPatch.safeParse({ slug: "x" }).success).toBe(false);
    expect(organizationSettingsPatch.safeParse({ name: "x" }).success).toBe(false);
    expect(organizationSettingsPatch.safeParse({}).success).toBe(false);
    expect(organizationSettingsPatch.safeParse({ defaultLocale: "pt" }).success).toBe(false);
    expect(organizationSettingsPatch.safeParse({ displayName: "x".repeat(81) }).success).toBe(
      false,
    );
  });
});

describe("adminErrorCode", () => {
  it("maps server error messages", () => {
    expect(adminErrorCode(new Error("forbidden"))).toBe("forbidden");
    expect(adminErrorCode(new Error("duplicate_name"))).toBe("duplicate_name");
    expect(adminErrorCode(new Error("notFound"))).toBe("not_found");
    expect(adminErrorCode(new Error("UNAUTHENTICATED"))).toBe("unauthenticated");
    expect(adminErrorCode(new Error("boom"))).toBe("failed");
  });
});
