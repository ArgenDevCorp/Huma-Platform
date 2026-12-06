import { describe, expect, it } from "vitest";
import { mapDbError } from "./errors";
import { escapeLike, sanitizeDraft } from "./service";
import { toRosterRow } from "./roster";

describe("mapDbError (design 1.1)", () => {
  it.each([
    [{ code: "42501", message: "forbidden" }, "forbidden"],
    [{ code: "P0002", message: "not_found" }, "not_found"],
    [{ code: "P0001", message: "invalid_transition" }, "invalid_transition"],
    [{ code: "P0001", message: "stale_version" }, "stale_version"],
    [{ code: "P0001", message: "holiday_exists" }, "holiday_exists"],
    [{ code: "P0001", message: "agreement_in_use" }, "agreement_in_use"],
    [{ code: "P0001", message: "employee_exited" }, "employee_exited"],
    [{ code: "P0001", message: "email_not_in_record" }, "email_not_in_record"],
    [{ code: "P0001", message: "email_quota_exceeded" }, "email_quota_exceeded"],
    [{ code: "P0001", message: "affects_current" }, "affects_current"],
    [{ code: "P0001", message: "effective_before_last_change" }, "effective_before_last_change"],
    [{ code: "P0001", message: "already_voided" }, "invalid_transition"],
    [{ code: "P0001", message: "buddy_is_manager" }, "buddy_is_manager"],
    [
      { code: "23505", message: 'duplicate key "employee_compensations_one_per_day"' },
      "compensation_duplicate_day",
    ],
    [{ code: "22023", message: "effectiveOn out of range" }, "invalid"],
    [{ code: "P0001", message: "something else" }, "invalid"],
    [
      {
        code: "23505",
        message: 'duplicate key value violates unique constraint "employees_org_work_email_key"',
      },
      "duplicate_email",
    ],
    [
      {
        code: "23505",
        message:
          'duplicate key value violates unique constraint "employee_sensitive_org_document_key"',
      },
      "duplicate_document",
    ],
    [{ code: "23505", message: "other_key" }, "invalid"],
    [{ code: "23514", message: "check" }, "invalid"],
    [{ code: "22023", message: "field x is not allowed" }, "invalid"],
    [{ code: "22P02", message: "invalid input value for enum" }, "invalid"],
    [{ code: "PGRST202", message: "function not found" }, "failed"],
    [null, "failed"],
  ] as const)("%o → %s", (error, expected) => {
    expect(mapDbError(error)).toBe(expected);
  });
});

describe("escapeLike", () => {
  it("escapes LIKE wildcards and backslashes", () => {
    expect(escapeLike("50%_off\\")).toBe("50\\%\\_off\\\\");
    expect(escapeLike("ana")).toBe("ana");
  });
});

describe("sanitizeDraft", () => {
  const payload = {
    firstName: "Ana",
    docType: "DNI",
    docNumber: "12345678",
    cuil: "20-12345678-3",
    emergency: [{ name: "X", relation: "Madre", phone: "1" }],
    docs: [{ name: "cv.pdf", category: "CV", file: { big: true } }, "junk"],
  };

  it("strips sensitive keys for non records editors", () => {
    const out = sanitizeDraft(payload, false);
    expect(out).not.toHaveProperty("docNumber");
    expect(out).not.toHaveProperty("cuil");
    expect(out).not.toHaveProperty("emergency");
    expect(out).not.toHaveProperty("docType");
    expect(out.firstName).toBe("Ana");
  });

  it("keeps them for records editors and always drops file blobs", () => {
    const out = sanitizeDraft(payload, true);
    expect(out.docNumber).toBe("12345678");
    expect(out.docs).toEqual([{ name: "cv.pdf", category: "CV" }]);
  });
});

describe("toRosterRow", () => {
  it("camelCases a view row", () => {
    const r = toRosterRow({
      id: "u1",
      file_number: 7,
      first_name: "Ana",
      last_name: "Martínez",
      full_name: "Ana Martínez",
      department_id: "d1",
      department_name: "Diseño",
      modality: "hybrid",
      hire_date: "2023-04-12",
      stage: "active",
      rehire_eligible: null,
    });
    expect(r).toMatchObject({
      id: "u1",
      fileNumber: 7,
      fullName: "Ana Martínez",
      departmentName: "Diseño",
      workEmail: null,
      exitDate: null,
      rehireEligible: null,
    });
  });
});

describe("mapDbError (B14 part B)", () => {
  it.each([
    "request_overlap",
    "notice_too_short",
    "below_min_days",
    "over_balance",
    "self_approval",
    "portal_disabled",
    "too_many_pending",
    "rate_limited",
    "blackout_blocked",
    "delegation_overlap",
  ] as const)("maps P0001 %s", (code) => {
    expect(mapDbError({ code: "P0001", message: code })).toBe(code);
  });

  it("keeps 22023 as invalid", () => {
    expect(mapDbError({ code: "22023", message: "invalid type" })).toBe("invalid");
  });
});
