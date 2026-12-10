import { describe, expect, it, vi } from "vitest";
import { cronJobs } from "@/server/cron/jobs";
import {
  purgeApiIdempotency,
  purgeExpiredCandidates,
  purgePublicCaptures,
  recruitingCronJobs,
} from "./cron";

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

  it("purges API idempotency replays hourly", async () => {
    const job = recruitingCronJobs.find(
      (entry) => entry.name === "recruiting.api_purge_idempotency",
    );
    expect(job?.shouldRun(new Date("2030-01-01T10:41:00Z"))).toBe(true);
    expect(job?.shouldRun(new Date("2030-01-01T10:42:00Z"))).toBe(false);
    const rpc = vi.fn().mockResolvedValue({ data: 4, error: null });
    await expect(purgeApiIdempotency({ rpc })).resolves.toEqual({ deleted: 4 });
    expect(rpc).toHaveBeenCalledWith("recruiting_api_purge_idempotency", { p_limit: 5000 });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("keeps purging API replays in batches until a short one", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: 5000, error: null })
      .mockResolvedValueOnce({ data: 5000, error: null })
      .mockResolvedValueOnce({ data: 12, error: null });
    await expect(purgeApiIdempotency({ rpc })).resolves.toEqual({ deleted: 10_012 });
    expect(rpc).toHaveBeenCalledTimes(3);
    const capped = vi.fn().mockResolvedValue({ data: 5000, error: null });
    await expect(purgeApiIdempotency({ rpc: capped }, 2)).resolves.toEqual({ deleted: 10_000 });
    expect(capped).toHaveBeenCalledTimes(2);
  });

  it("fails loudly when the database refuses", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "boom" } });
    await expect(purgePublicCaptures({ rpc })).rejects.toThrow("recruiting_purge_captures_failed");
  });

  it("purges expired candidates daily and empties the trash only for confirmed objects", async () => {
    const job = recruitingCronJobs.find((entry) => entry.name === "recruiting.purge_expired");
    expect(job?.shouldRun(new Date("2030-01-01T04:23:00Z"))).toBe(true);
    expect(job?.shouldRun(new Date("2030-01-01T05:23:00Z"))).toBe(false);
    const rpc = vi.fn(async (fn: string) => {
      if (fn === "recruiting_purge_expired") return { data: 2, error: null };
      if (fn === "recruiting_trash_pending")
        return { data: [{ object_path: "a" }, { object_path: "b" }], error: null };
      return { data: 1, error: null };
    });
    const removeMany = vi.fn(async () => ["a"]);
    await expect(purgeExpiredCandidates({ rpc, removeMany })).resolves.toEqual({
      candidates: 2,
      objects: 1,
    });
    expect(removeMany).toHaveBeenCalledWith(["a", "b"]);
    expect(rpc).toHaveBeenCalledWith("recruiting_trash_done", { p_paths: ["a"] });
  });
});
