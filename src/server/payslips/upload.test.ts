import { beforeEach, describe, expect, it, vi } from "vitest";

const order: string[] = [];
const rpc = vi.fn();
const uploadObject = vi.fn(async () => {
  order.push("upload");
});

vi.mock("@tanstack/react-start/server", () => ({ setResponseStatus: vi.fn() }));
vi.mock("../supabase", () => ({ createAdminClient: () => ({ rpc }) }));
vi.mock("../files/storage", () => ({
  uploadObject,
  payslipObjectPath: (o: string, f: string) => `${o}/payslips/${f}`,
}));

const { reserveAndUploadPayslip } = await import("./upload");

const upload = {
  id: "60000000-0000-0000-0000-0000000000aa",
  originalName: "recibo-2026-11-mensual-1.pdf",
  mime: "application/pdf",
  sizeBytes: 10,
  sha256: "a".repeat(64),
  scanStatus: "pending" as const,
  bytes: new Uint8Array(10),
};

describe("payslip upload reservation (B15 security fixes)", () => {
  beforeEach(() => {
    order.length = 0;
    rpc.mockReset();
    uploadObject.mockClear();
  });

  it("reserves id, sha256 and verdict with the service role before uploading", async () => {
    rpc.mockImplementation(async () => {
      order.push("reserve");
      return { data: null, error: null };
    });
    await reserveAndUploadPayslip("org", "org/payslips/x", upload as never);
    expect(order).toEqual(["reserve", "upload"]);
    expect(rpc).toHaveBeenCalledWith("payslip_reserve_upload", {
      p_org: "org",
      p_file_id: upload.id,
      p_sha256: upload.sha256,
      p_scan_status: "pending",
    });
  });

  it("never uploads when the reservation fails", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "22023", message: "invalid reservation" } });
    await expect(
      reserveAndUploadPayslip("org", "org/payslips/x", upload as never),
    ).rejects.toThrow();
    expect(uploadObject).not.toHaveBeenCalled();
  });
});
