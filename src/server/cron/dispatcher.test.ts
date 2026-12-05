import { describe, expect, it, vi } from "vitest";

vi.mock("./jobs", () => ({ cronJobs: [] }));

import { runCronTick } from "./dispatcher";
import type { CronJob } from "./jobs";

const job = (name: string, over: Partial<CronJob> = {}): CronJob => ({
  name,
  shouldRun: () => true,
  budgetMs: 1000,
  run: async () => undefined,
  ...over,
});

describe("runCronTick", () => {
  it("runs due jobs, isolates errors and timeouts, skips the rest", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const report = await runCronTick(new Date("2026-12-05T03:00:00Z"), [
      job("a"),
      job("b", { run: async () => Promise.reject(new Error("x")) }),
      job("c", { budgetMs: 10, run: () => new Promise((r) => setTimeout(r, 200)) }),
      job("d", { shouldRun: () => false }),
    ]);
    expect(report.jobs).toEqual({ a: "ok", b: "error", c: "timeout", d: "skipped" });
    expect(log.mock.calls.at(-1)?.[0]).toMatch(/^cron\.tick /);
    log.mockRestore();
  });
});
