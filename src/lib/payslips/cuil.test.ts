import { describe, expect, it } from "vitest";
import {
  dniVariantsFromCuil,
  findCuils,
  isPersonCuil,
  maskCuil,
  maskDigitRuns,
  normalizeCuil,
} from "./cuil";

// Valid check digits (mod 11).
const CUIL_A = "20123456786";
const CUIL_B = "27012345688";
const COMPANY = "30712345671";

describe("cuil helpers", () => {
  it("validates person CUILs with check digit", () => {
    expect(isPersonCuil(CUIL_A)).toBe(true);
    expect(isPersonCuil("20-12345678-6")).toBe(true);
    expect(isPersonCuil("20123456787")).toBe(false);
    // Company prefix: never a CUIL.
    expect(isPersonCuil(COMPANY)).toBe(false);
  });

  it("normalizes separators", () => {
    expect(normalizeCuil("20.12345678.6")).toBe(CUIL_A);
    expect(normalizeCuil("20 12345678 6")).toBe(CUIL_A);
  });

  it("finds CUILs with separators and drops the employer CUIT", () => {
    const text = `Empleador CUIT 30-71234567-1  CUIL: 20-12345678-6  y 27.01234568.8`;
    expect(findCuils(text, COMPANY)).toEqual([CUIL_A, CUIL_B]);
  });

  it("drops a sole-proprietor employer whose CUIT looks like a CUIL (decision 14)", () => {
    const text = `Empleador 27-01234568-8 Trabajador 20-12345678-6`;
    expect(findCuils(text, "27-01234568-8")).toEqual([CUIL_A]);
    expect(findCuils(text, null)).toEqual([CUIL_B, CUIL_A]);
  });

  it("ignores digits inside longer numbers (CBU)", () => {
    expect(findCuils(`CBU 0${CUIL_A}0000000000`, null)).toEqual([]);
  });

  it("derives the DNI with and without the leading zero", () => {
    expect(dniVariantsFromCuil(CUIL_A)).toEqual(["12345678"]);
    expect(dniVariantsFromCuil(CUIL_B)).toEqual(["01234568", "1234568"]);
    expect(dniVariantsFromCuil("123")).toEqual([]);
  });

  it("masks CUILs and digit runs (decision 17)", () => {
    expect(maskCuil(CUIL_A)).toBe("20-****5678-6");
    expect(maskDigitRuns("20-12345678-6 PEREZ.pdf")).toBe("••••••••786 PEREZ.pdf");
    expect(maskDigitRuns("recibo 123456.pdf")).toBe("recibo 123456.pdf");
    expect(maskDigitRuns("dni 12.345.678")).toBe("dni •••••678");
    // Same separator class as private.payslip_no_digit_run ([^0-9A-Za-z]).
    expect(maskDigitRuns("Recibo_2026-11_00123.pdf")).toBe("Recibo_••••••••123.pdf");
    expect(maskDigitRuns("2026/11/123.pdf")).toBe("••••••123.pdf");
    expect(maskDigitRuns("recibos_2026_11_1.zip")).toBe("recibos_••••111.zip");
    expect(maskDigitRuns("20—12345678—6.pdf")).toBe("••••••••786.pdf");
  });
});
