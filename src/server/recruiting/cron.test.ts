import { describe, expect, it, vi } from "vitest";
import { cronJobs } from "@/server/cron/jobs";
import { purgePublicCaptures, recruitingCronJobs } from "./cron";

describe("recruiting cron", () => {
  it("is registered in the cron tick", () => {
    const names = cronJobs.map((job) => job.name);
    for (const job of recruitingCronJobs) expect(names).toContain(job.name);
  });

  it("purges expired captures every 15 minutes", () => {
    const job = recruitingCronJobs.find((entry) => entry.name === "recruiting.purge_captures");
    expect(job?.shouldRun(new Date("2030-01-01T10:07:00Z"))).toBe(true);
    expect(job?.shouldRun(new Date("2030-01-01T10:08:00Z"))).toBe(false);
  });

  it("keeps deleting full batches and stops on a partial one", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: 200, error: null })
      .mockResolvedValueOnce({ data: 3, error: null });
    await expect(purgePublicCaptures({ rpc })).resolves.toEqual({ deleted: 203 });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenCalledWith("recruiting_purge_public_captures", { p_limit: 200 });
  });

  it("fails loudly when the database refuses", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "boom" } });
    await expect(purgePublicCaptures({ rpc })).rejects.toThrow("recruiting_purge_captures_failed");
  });
});
