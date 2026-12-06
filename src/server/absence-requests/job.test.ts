import { describe, expect, it, vi } from "vitest";
import { cronJobs } from "../cron/jobs";
import { notifyAssignments, runAbsenceRequestsJob, type AbsenceJobDeps } from "./job";

const ID = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

function deps(pending: string[]) {
  let n = 0;
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    if (fn === "absence_requests_pending_notifications") return { data: pending, error: null };
    if (fn === "absence_assignment_notify") {
      const items = args.p_items as { assignmentId: string }[];
      return {
        data: items.map((i) => ({ assignmentId: i.assignmentId, status: "notified" })),
        error: null,
      };
    }
    return { data: { escalated: 0 }, error: null };
  });
  const d: AbsenceJobDeps = {
    rpc,
    newLink: async () => {
      n++;
      return { nonce: "A".repeat(21) + String(n % 10), tokenHash: String(n % 10).repeat(64) };
    },
  };
  return { d, rpc };
}

describe("runAbsenceRequestsJob", () => {
  it("sweeps with two database calls per tick, not one per assignment", async () => {
    const { d, rpc } = deps([ID(1), ID(2), ID(3)]);
    const out = await runAbsenceRequestsJob(d, new Date("2027-03-01T12:01:00Z"));
    expect(out.notified).toBe(3);
    expect(rpc).toHaveBeenCalledTimes(2);
    const [, notify] = rpc.mock.calls;
    expect(notify[0]).toBe("absence_assignment_notify");
    const items = notify[1].p_items as { tokenHash: string; tokenNonce: string }[];
    expect(items).toHaveLength(3);
    for (const i of items) {
      expect(i.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(i).not.toHaveProperty("token");
    }
  });

  it("does not call notify when nothing is pending", async () => {
    const { d, rpc } = deps([]);
    await runAbsenceRequestsJob(d, new Date("2027-03-01T12:01:00Z"));
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("runs the maintenance at minute 10 of each quarter only", async () => {
    const { d, rpc } = deps([]);
    await runAbsenceRequestsJob(d, new Date("2027-03-01T12:25:00Z"));
    expect(rpc.mock.calls.map((c) => c[0])).toContain("run_absence_request_jobs");
    rpc.mockClear();
    await runAbsenceRequestsJob(d, new Date("2027-03-01T12:05:00Z"));
    expect(rpc.mock.calls.map((c) => c[0])).not.toContain("run_absence_request_jobs");
  });
});

describe("notifyAssignments", () => {
  it("dedupes ids and caps the batch at 50", async () => {
    const { d, rpc } = deps([]);
    const ids = Array.from({ length: 60 }, (_, i) => ID(i));
    await notifyAssignments([...ids, ID(1)], null, d);
    expect((rpc.mock.calls[0][1].p_items as unknown[]).length).toBe(50);
  });
});

describe("cron registration", () => {
  it("runs before the mail drain", () => {
    const names = cronJobs.map((j) => j.name);
    expect(names.indexOf("absence_requests.run")).toBeGreaterThanOrEqual(0);
    expect(names.indexOf("absence_requests.run")).toBeLessThan(names.indexOf("email.drain"));
  });
});
