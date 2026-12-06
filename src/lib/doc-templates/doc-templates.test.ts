import { describe, expect, it } from "vitest";
import { unsupportedChars } from "@/server/pdf/winansi";
import { parseGenerationCsv } from "./csv-import";
import {
  buildVariableValues,
  findMissing,
  findUnsupported,
  formatCuil,
  formatLongDate,
  formatSeniority,
  type EmployeeDocData,
  type FillLabels,
} from "./fill";
import {
  customFieldsSchema,
  pageSettingsSchema,
  parseDecimal,
  validateFieldValues,
} from "./schemas";
import { DEFAULT_PAGE_SETTINGS, type CustomField } from "./types";
import { BLOCK_VARIABLES, classifyTemplate, DOC_VARIABLES, variableClass } from "./variables";

/** Literal catalog of docs/B16-DESIGN.md (the pgTAP test uses the same list). */
const CATALOG = {
  basic:
    "nombre apellido nombre_completo legajo puesto area ubicacion modalidad tipo_contrato jornada fecha_ingreso fecha_egreso antiguedad jefe mail_laboral empresa razon_social cuit_empresa fecha_hoy",
  personal: "fecha_nacimiento nacionalidad mail_personal telefono",
  sensitive: "tipo_documento numero_documento cuil",
};

const labels: FillLabels = {
  values: {
    modality: { remote: "Remota" },
    contractType: { employee: "Relación de dependencia" },
    workSchedule: { full_time: "Completa" },
    documentType: { dni: "DNI" },
  },
  seniority: {
    yearOne: "1 año",
    yearOther: "{n} años",
    monthOne: "1 mes",
    monthOther: "{n} meses",
  },
};

const emp: EmployeeDocData = {
  firstName: "Ana",
  lastName: "Pérez",
  fullName: "Ana Pérez",
  fileNumber: 42,
  position: "Analista",
  department: "Finanzas",
  location: "CABA",
  modality: "remote",
  contractType: "employee",
  workSchedule: "full_time",
  hireDate: "2024-02-29",
  exitDate: null,
  managerName: null,
  workEmail: "ana@example.com",
  birthDate: "1990-01-01",
  personalEmail: null,
  documentType: "dni",
  documentNumber: "30123456",
  cuil: "20301234569",
};

describe("variables", () => {
  it("matches the literal catalog", () => {
    expect(DOC_VARIABLES.basic.join(" ")).toBe(CATALOG.basic);
    expect(DOC_VARIABLES.personal.join(" ")).toBe(CATALOG.personal);
    expect(DOC_VARIABLES.sensitive.join(" ")).toBe(CATALOG.sensitive);
    expect([...BLOCK_VARIABLES]).toEqual(["empresa", "razon_social", "cuit_empresa"]);
    expect(variableClass("campo_remuneracion")).toBe("custom");
    expect(variableClass("campo_1")).toBe("unknown");
    expect(variableClass("no_existe")).toBe("unknown");
  });

  it("classifies like the database", () => {
    const fields: CustomField[] = [{ key: "campo_x", label: "X", type: "text", required: true }];
    const res = classifyTemplate(
      [
        {
          locale: "es",
          title: "T {{nombre}} {{campo_x}} {{telefono}}",
          body: "<p>{{campo_y}} {{zzz}}</p>",
        },
        {
          locale: "en",
          title: "T",
          body: "<p>{{cuil}} &#123;&#123;numero_documento&#125;&#125;</p>",
        },
      ],
      fields,
    );
    expect(res.usesSensitive).toBe(true);
    expect(res.restrictedInTitle).toEqual(["campo_x", "telefono"]);
    expect(res.unknown).toEqual(["zzz"]);
    expect(res.undeclared).toEqual(["campo_y"]);
  });
});

describe("fill", () => {
  it("formats dates, seniority and CUIL", () => {
    expect(formatLongDate("2026-12-05", "es")).toBe("5 de diciembre de 2026");
    expect(formatLongDate("2024-02-29", "en")).toBe("February 29, 2024");
    expect(formatSeniority("2026-03-10", "2026-12-05", labels.seniority)).toBe("8 meses");
    expect(formatSeniority("2024-02-29", "2026-02-28", labels.seniority)).toBe("1 año");
    expect(formatCuil("20301234569")).toBe("20-30123456-9");
    expect(formatCuil("20-30123456-9")).toBe("20-30123456-9");
  });

  it("only builds the enabled classes", () => {
    const org = { displayName: "ACME", legalName: "ACME S.A.", taxId: "30712345671" };
    const base = buildVariableValues(emp, org, {
      locale: "es",
      today: "2026-12-05",
      labels,
      includePersonal: false,
      includeSensitive: false,
    });
    expect(base.cuil).toBeUndefined();
    expect(base.fecha_nacimiento).toBeUndefined();
    expect(base.modalidad).toBe("Remota");
    expect(base.cuit_empresa).toBe("30-71234567-1");
    const full = buildVariableValues(emp, org, {
      locale: "es",
      today: "2026-12-05",
      labels,
      includePersonal: true,
      includeSensitive: true,
      fields: [{ key: "campo_monto", label: "M", type: "money", required: true, currency: "ARS" }],
      fieldValues: { campo_monto: 1234.5 },
    });
    expect(full.cuil).toBe("20-30123456-9");
    expect(full.tipo_documento).toBe("DNI");
    expect(full.campo_monto).toMatch(/1\.234,50/);
    expect(findMissing(["jefe", "nombre"], full)).toEqual(["jefe"]);
    expect(findUnsupported(["nombre"], { nombre: "Łukasz" }, unsupportedChars)).toEqual(["nombre"]);
  });
});

describe("schemas", () => {
  it("validates settings and fields", () => {
    expect(pageSettingsSchema.safeParse(DEFAULT_PAGE_SETTINGS).success).toBe(true);
    expect(pageSettingsSchema.safeParse({ ...DEFAULT_PAGE_SETTINGS, extra: 1 }).success).toBe(
      false,
    );
    expect(
      customFieldsSchema.safeParse([{ key: "campo_m", label: "M", type: "money", required: true }])
        .success,
    ).toBe(false);
    expect(parseDecimal("1.234,56")).toBe(1234.56);
    expect(parseDecimal("1234.5")).toBe(1234.5);
    expect(parseDecimal("abc")).toBeNull();
  });

  it("validates field values without echoing them", () => {
    const fields: CustomField[] = [
      { key: "campo_fecha", label: "F", type: "date", required: true },
      { key: "campo_num", label: "N", type: "number", required: false },
    ];
    const bad = validateFieldValues(fields, { campo_num: "secreto-no-numero" });
    expect(bad).toEqual({
      ok: false,
      errors: [
        { key: "campo_fecha", reason: "missing" },
        { key: "campo_num", reason: "type" },
      ],
    });
    expect(JSON.stringify(bad)).not.toContain("secreto");
  });
});

describe("csv-import", () => {
  const fields: CustomField[] = [
    { key: "campo_monto", label: "M", type: "money", required: true, currency: "ARS" },
  ];
  const roster = new Map([
    ["1", "emp-1"],
    ["2", "emp-2"],
  ]);

  it("reads a Spanish Excel CSV (;, BOM, decimal comma)", () => {
    const res = parseGenerationCsv(
      '\uFEFFlegajo;campo_monto\r\n1;"1.234,50"\r\n2;10\r\n',
      fields,
      roster,
    );
    expect(res.errors).toEqual([]);
    expect(res.values).toEqual({ "emp-1": { campo_monto: 1234.5 }, "emp-2": { campo_monto: 10 } });
  });

  it("reports row and column, never the value", () => {
    const res = parseGenerationCsv("legajo,campo_monto\n9,1\n1,secreto\n1,2\n2,\n", fields, roster);
    expect(res.errors).toEqual([
      { row: 2, column: "legajo", reason: "unknown_employee" },
      { row: 3, column: "campo_monto", reason: "type" },
      { row: 4, column: "legajo", reason: "duplicate" },
      { row: 5, column: "campo_monto", reason: "missing" },
    ]);
    expect(JSON.stringify(res)).not.toContain("secreto");
  });

  it("rejects unknown columns and oversize files", () => {
    expect(parseGenerationCsv("legajo;otra\n1;x", fields, roster).errors[0].reason).toBe(
      "unknown_column",
    );
    const rows = Array.from({ length: 201 }, (_, i) => `${i};1`).join("\n");
    expect(parseGenerationCsv(`legajo;campo_monto\n${rows}`, fields, roster).errors[0].reason).toBe(
      "too_many_rows",
    );
  });
});
