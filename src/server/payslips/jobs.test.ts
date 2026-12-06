import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  payslipJobs,
  runPayslipDispatch,
  runPayslipPurge,
  runPayslipReminders,
  type PayslipJobDeps,
} from "./jobs";

function deps(rpc: (name: string) => { data?: unknown }, enabled = true) {
  const calls: [string, unknown][] = [];
  const d: PayslipJobDeps = {
    db: () =>
      ({
        rpc: async (name: string, args: unknown) => {
          calls.push([name, args]);
          return { data: null, error: null, ...rpc(name) };
        },
      }) as unknown as SupabaseClient,
    newLink: async () => ({ nonce: "n", tokenHash: "h" }),
    remove: async (p: string) => {
      if (p === "bad") throw new Error("x");
    },
    enabled: () => enabled,
  };
  return { d, calls };
}

describe("payslip jobs (B15 T3)", () => {
  it("dispatch groups items per batch with one link each", async () => {
    const { d, calls } = deps((name) =>
      name === "payslip_dispatch_queue"
        ? {
            data: [
              { organization_id: "o", batch_id: "b1", item_id: "i1" },
              { organization_id: "o", batch_id: "b2", item_id: "i2" },
              { organization_id: "o", batch_id: "b1", item_id: "i3" },
            ],
          }
        : { data: { dispatched: 1 } },
    );
    expect(await runPayslipDispatch(d)).toBe(2);
    const svc = calls.filter(([n]) => n === "payslip_dispatch_items_service");
    expect(svc).toHaveLength(2);
    expect((svc[0][1] as { p_links: unknown[] }).p_links).toHaveLength(2);
  });

  it("counts only what the database dispatched (paused batches count zero)", async () => {
    const { d } = deps((name) =>
      name === "payslip_dispatch_queue"
        ? { data: [{ organization_id: "o", batch_id: "b1", item_id: "i1" }] }
        : { data: { paused: true } },
    );
    expect(await runPayslipDispatch(d)).toBe(0);
  });

  it("does nothing with the flag off", async () => {
    const { d, calls } = deps(() => ({}), false);
    expect(await runPayslipDispatch(d)).toBe(0);
    expect(await runPayslipReminders(d, new Date())).toBe(0);
    expect(calls).toHaveLength(0);
  });

  it("purge removes objects and confirms only the removed ones", async () => {
    const { d, calls } = deps((name) =>
      name === "payslip_trash_pending"
        ? { data: [{ object_path: "a" }, { object_path: "bad" }] }
        : {},
    );
    expect(await runPayslipPurge(d)).toBe(1);
    expect(calls.find(([n]) => n === "payslip_trash_done")?.[1]).toEqual({ p_paths: ["a"] });
  });

  it("schedules", () => {
    const at = (h: number, m: number) => new Date(Date.UTC(2026, 11, 7, h, m));
    const [dispatch, reminders, purge] = payslipJobs;
    expect(dispatch.shouldRun(at(1, 1))).toBe(true);
    expect(reminders.shouldRun(at(1, 17))).toBe(true);
    expect(reminders.shouldRun(at(1, 18))).toBe(false);
    expect(purge.shouldRun(at(3, 30))).toBe(true);
  });
});
