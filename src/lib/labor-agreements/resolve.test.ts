import { describe, expect, it } from "vitest";
import { resolveAgreement } from "./resolve";
import { LCT_RULES } from "./templates";
import type { AgreementAssignment, AgreementDefault, LaborAgreement } from "./types";

const agr = (id: string, name: string): LaborAgreement => ({
  id,
  kind: "cct",
  name,
  code: null,
  templateKey: null,
  countryCode: "AR",
  rules: LCT_RULES,
  notes: null,
  version: 1,
  archivedAt: null,
});
const AGREEMENTS = [agr("lct", "LCT"), agr("uom", "UOM"), agr("bank", "Bancarios")];
// Same fixtures as supabase/tests/database/b17_labor_agreements.test.sql (cases R1-R6).
const DEFAULTS: AgreementDefault[] = [
  { scope: "organization", locationId: null, departmentId: null, agreementId: "lct" },
  { scope: "location", locationId: "planta", departmentId: null, agreementId: "uom" },
  { scope: "department", locationId: null, departmentId: "admin", agreementId: "lct" },
];
type Emp = { id: string; departmentId: string | null; locationId: string | null };
const e1: Emp = { id: "e1", departmentId: "admin", locationId: "planta" };
const e2: Emp = { id: "e2", departmentId: "deposito", locationId: "planta" };
const e3: Emp = { id: "e3", departmentId: "deposito", locationId: null };
const ASSIGN: AgreementAssignment[] = [
  { id: "x1", employeeId: "e3", agreementId: "bank", effectiveFrom: "2020-01-01", category: null },
  { id: "x2", employeeId: "e3", agreementId: null, effectiveFrom: "2099-03-08", category: null },
];

const resolve = (employee: Emp, on: string) =>
  resolveAgreement({
    employee,
    on,
    assignments: ASSIGN,
    defaults: DEFAULTS,
    agreements: AGREEMENTS,
  });

describe("resolveAgreement — parity cases", () => {
  it("R1: department beats location", () => {
    expect(resolve(e1, "2099-12-31")).toMatchObject({
      agreement: { id: "lct" },
      origin: "department",
    });
  });
  it("R2: location beats company", () => {
    expect(resolve(e2, "2099-12-31")).toMatchObject({
      agreement: { id: "uom" },
      origin: "location",
    });
  });
  it("R3: company default", () => {
    expect(
      resolveAgreement({
        employee: e3,
        on: "2099-12-31",
        assignments: [],
        defaults: DEFAULTS,
        agreements: AGREEMENTS,
      }),
    ).toMatchObject({ agreement: { id: "lct" }, origin: "organization" });
  });
  it("R4: the assignment in force on the date wins", () => {
    expect(resolve(e3, "2099-03-07")).toMatchObject({
      agreement: { id: "bank" },
      origin: "employee",
    });
  });
  it("R5: a null assignment returns to the default", () => {
    expect(resolve(e3, "2099-12-31")).toMatchObject({
      agreement: { id: "lct" },
      origin: "organization",
    });
  });
  it("R6: no default at all → fallback", () => {
    expect(
      resolveAgreement({
        employee: e3,
        on: "2010-01-01",
        assignments: [],
        defaults: [],
        agreements: AGREEMENTS,
      }),
    ).toMatchObject({ agreement: null, origin: "fallback" });
  });
});
