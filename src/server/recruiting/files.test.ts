import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_FILE_BYTES } from "@/lib/files/limits";
import { getScanner } from "@/server/files/scanner";
import { removeObject, signDownload, uploadObject } from "@/server/files/storage";
import type { PeopleContext } from "@/server/people/context";
import { createAdminClient } from "@/server/supabase";
import { getRecruitingCvDownloadUrl, uploadRecruitingCv } from "./files";

vi.mock("@tanstack/react-start/server", () => ({ setResponseStatus: vi.fn() }));
vi.mock("@/server/files/scanner", () => ({ getScanner: vi.fn() }));
vi.mock("@/server/supabase", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/server/files/storage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/files/storage")>()),
  removeObject: vi.fn(),
  signDownload: vi.fn(),
  uploadObject: vi.fn(),
}));

const orgId = "10000000-0000-4000-8000-000000000001";
const jobId = "20000000-0000-4000-8000-000000000001";
const applicationId = "30000000-0000-4000-8000-000000000001";
const userId = "40000000-0000-4000-8000-000000000001";
const fileId = "50000000-0000-4000-8000-000000000001";
const input = { jobId, applicationId };
const pdf = () => new File(["%PDF-1.7\nsynthetic"], "fixture.pdf", { type: "application/pdf" });

function context(rpc: ReturnType<typeof vi.fn>) {
  return { orgId, userId, ip: null, db: { rpc } } as unknown as PeopleContext;
}

function mockRegistration(error: { code: string; message: string } | null = null) {
  const rpc = vi.fn((_name: string, args: { p_file: { id: string; scanStatus: string } }) => ({
    single: () =>
      Promise.resolve({
        data: error ? null : { id: args.p_file.id, scan_status: args.p_file.scanStatus },
        error,
      }),
  }));
  vi.mocked(createAdminClient).mockReturnValue({ rpc } as unknown as ReturnType<
    typeof createAdminClient
  >);
  return rpc;
}

describe("recruiting CV service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getScanner).mockReturnValue({
      enabled: true,
      name: "test",
      scan: vi.fn().mockResolvedValue({ status: "clean" }),
    });
  });

  it("stores a verified PDF under the recruiting prefix and returns only status", async () => {
    const rpc = mockRegistration();
    const result = await uploadRecruitingCv(context(vi.fn().mockResolvedValue({ error: null })), {
      ...input,
      file: pdf(),
    });
    expect(result).toEqual({ id: expect.any(String), scanStatus: "clean" });
    expect(uploadObject).toHaveBeenCalledWith(
      `${orgId}/recruiting/${result.id}`,
      expect.any(Uint8Array),
      "application/pdf",
    );
    expect(rpc).toHaveBeenCalledWith("register_recruiting_cv", {
      p_job: jobId,
      p_application: applicationId,
      p_actor: userId,
      p_file: expect.objectContaining({ scanStatus: "clean" }),
    });
  });

  it("rejects oversized uploads and non-PDF content before storage", async () => {
    const ctx = context(vi.fn().mockResolvedValue({ error: null }));
    const oversized = new File([new Uint8Array(MAX_FILE_BYTES + 1)], "large.pdf");
    await expect(uploadRecruitingCv(ctx, { ...input, file: oversized })).rejects.toThrow(
      "too_large",
    );
    await expect(
      uploadRecruitingCv(ctx, {
        ...input,
        file: new File(["unrelated"], "invalid.pdf"),
      }),
    ).rejects.toThrow();
    expect(uploadObject).not.toHaveBeenCalled();
  });

  it("registers the scanner-unavailable verdict for re-scanning", async () => {
    vi.mocked(getScanner).mockReturnValue({
      enabled: true,
      name: "test",
      scan: vi.fn().mockResolvedValue({ status: "pending" }),
    });
    mockRegistration();
    const ctx = context(vi.fn().mockResolvedValue({ error: null }));
    await expect(uploadRecruitingCv(ctx, { ...input, file: pdf() })).resolves.toMatchObject({
      scanStatus: "pending",
    });
  });

  it("removes the object if registration is rejected by SQL", async () => {
    mockRegistration({ code: "42501", message: "forbidden" });
    const ctx = context(vi.fn().mockResolvedValue({ error: null }));
    await expect(uploadRecruitingCv(ctx, { ...input, file: pdf() })).rejects.toThrow("forbidden");
    expect(removeObject).toHaveBeenCalledWith(vi.mocked(uploadObject).mock.calls[0][0]);
  });

  it("signs only the path returned by successful scoped authorization", async () => {
    const single = vi.fn().mockResolvedValueOnce({
      data: null,
      error: { code: "P0001", message: "file_not_ready" },
    });
    const ctx = context(vi.fn().mockReturnValue({ single }));
    await expect(getRecruitingCvDownloadUrl(ctx, input)).rejects.toThrow("file_not_ready");
    expect(signDownload).not.toHaveBeenCalled();

    const path = `${orgId}/recruiting/${fileId}`;
    single.mockResolvedValueOnce({
      data: {
        object_path: path,
        download_name: "fixture.pdf",
        mime_type: "application/pdf",
      },
      error: null,
    });
    await getRecruitingCvDownloadUrl(ctx, input);
    expect(signDownload).toHaveBeenCalledWith(path, "fixture.pdf");
  });
});
