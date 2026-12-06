import { describe, expect, it, vi } from "vitest";

const upload = vi.fn();
vi.mock("../supabase", () => ({
  createAdminClient: () => ({ storage: { from: () => ({ upload }) } }),
}));

const { documentObjectPath, employeeObjectPath, payslipObjectPath, uploadObject } =
  await import("./storage");

const ORG = "10000000-0000-0000-0000-000000000001";
const EMP = "50000000-0000-0000-0000-0000000000a1";
const FILE = "71000000-0000-0000-0000-000000000001";

describe("object paths", () => {
  it("builds the layout the RPC and the stored_files check expect", () => {
    expect(employeeObjectPath(ORG, EMP, FILE)).toBe(`${ORG}/employees/${EMP}/${FILE}`);
    expect(documentObjectPath(ORG, FILE)).toBe(`${ORG}/documents/${FILE}`);
    expect(payslipObjectPath(ORG, FILE)).toBe(`${ORG}/payslips/${FILE}`);
  });

  it("lowercases uuids like Postgres uuid::text", () => {
    expect(documentObjectPath(ORG.toUpperCase(), FILE.toUpperCase())).toBe(
      `${ORG}/documents/${FILE}`,
    );
  });

  // Regression (B3 security review): uploads use the admin client, which bypasses storage RLS,
  // so the path builder itself must refuse anything but uuids.
  it.each([
    "..",
    `${EMP}/../..`,
    `../${EMP}`,
    `${EMP}/x`,
    `${EMP}%2F..`,
    "",
    " " + EMP,
    "not-a-uuid",
  ])("rejects segment %j", (bad) => {
    expect(() => employeeObjectPath(ORG, bad, FILE)).toThrow("invalid");
    expect(() => employeeObjectPath(bad, EMP, FILE)).toThrow("invalid");
    expect(() => employeeObjectPath(ORG, EMP, bad)).toThrow("invalid");
    expect(() => documentObjectPath(bad, FILE)).toThrow("invalid");
    expect(() => documentObjectPath(ORG, bad)).toThrow("invalid");
  });
});

describe("uploadObject", () => {
  it("uploads with the admin client, no upsert, server-chosen content type", async () => {
    upload.mockResolvedValueOnce({ error: null });
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
    await uploadObject(`${ORG}/documents/${FILE}`, bytes, "application/pdf");
    expect(upload).toHaveBeenCalledWith(`${ORG}/documents/${FILE}`, bytes, {
      upsert: false,
      contentType: "application/pdf",
      cacheControl: "0",
    });
  });
});
