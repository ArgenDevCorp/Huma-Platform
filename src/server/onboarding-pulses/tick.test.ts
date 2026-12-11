import { afterEach, describe, expect, it, vi } from "vitest";
import { runOnboardingTick, type OnboardingTickDeps } from "./tick";

const ORG = "00000000-0000-4000-8000-000000000001";
const EMP = "00000000-0000-4000-8000-000000000002";
const BUD = "00000000-0000-4000-8000-000000000003";

function fake(over: Partial<Record<string, { data: unknown; error: { code?: string } | null }>>) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const deps: OnboardingTickDeps = {
    rpc: async (fn, args) => {
      calls.push({ fn, args });
      if (fn in over) {
        const v = over[fn]!;
        if (v.error?.code === "throw") throw new Error("boom");
        return v;
      }
      return { data: 0, error: null };
    },
    newLink: async () => ({ nonce: "n".repeat(22), tokenHash: "a".repeat(64) }),
  };
  return { deps, calls };
}

afterEach(() => vi.restoreAllMocks());

describe("onboarding tick", () => {
  it("runs the steps in order and no purge outside 03 UTC", async () => {
    const { deps, calls } = fake({});
    await runOnboardingTick(deps, new Date("2027-01-11T13:09:00Z"));
    expect(calls.map((c) => c.fn)).toEqual([
      "onboarding_pulse_expire",
      "onboarding_materialize_due",
      "onboarding_pulse_due",
      "onboarding_pulse_due_reminders",
      "onboarding_health_process",
    ]);
  });

  it("purges at 03 UTC", async () => {
    const { deps, calls } = fake({});
    await runOnboardingTick(deps, new Date("2027-01-11T03:09:00Z"));
    expect(calls.map((c) => c.fn).slice(-2)).toEqual([
      "onboarding_pulse_purge",
      "onboarding_health_purge",
    ]);
  });

  it("passes the same now to due and issue and builds a valid item", async () => {
    const { deps, calls } = fake({
      onboarding_pulse_due: {
        data: [
          {
            organization_id: ORG,
            employee_id: EMP,
            audience: "buddy",
            offset_days: 7,
            stage: "first_week",
            due_on: "2027-01-11",
            respondent_employee_id: BUD,
            locale: "es",
            subject_first_name: "Ana",
            has_buddy: true,
          },
        ],
        error: null,
      },
      onboarding_pulse_issue: { data: 1, error: null },
    });
    const now = new Date("2027-01-11T13:09:00Z");
    const report = await runOnboardingTick(deps, now);
    const due = calls.find((c) => c.fn === "onboarding_pulse_due")!;
    const issue = calls.find((c) => c.fn === "onboarding_pulse_issue")!;
    expect(issue.args.p_now).toBe(due.args.p_now);
    expect(due.args.p_limit).toBe(50);
    const item = (issue.args.p_items as Record<string, unknown>[])[0];
    expect(item).toMatchObject({
      organizationId: ORG,
      audience: "buddy",
      respondentEmployeeId: BUD,
      tokenNonce: "n".repeat(22),
    });
    expect(JSON.stringify(item.questions)).toContain("Ana");
    expect(report.issued).toBe(1);
  });

  it("an error does not stop the next steps, and logs carry no tokens or ids", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const { deps, calls } = fake({
      onboarding_pulse_expire: { data: null, error: { code: "throw" } },
      onboarding_materialize_due: {
        data: [{ organization_id: ORG, employee_id: EMP, hire_date: "2027-01-04" }],
        error: null,
      },
      onboarding_pulse_due: { data: null, error: { code: "XX000" } },
    });
    const report = await runOnboardingTick(deps, new Date("2027-01-11T13:09:00Z"));
    expect(report.expired).toBeNull();
    expect(calls.map((c) => c.fn)).toContain("onboarding_health_process");
    const mat = calls.find((c) => c.fn === "onboarding_materialize_checklists")!;
    const state = (mat.args.p_items as { state: { phases: unknown[] } }[])[0].state;
    expect(state.phases.length).toBeGreaterThan(0);
    const logs = [...err.mock.calls, ...info.mock.calls].flat().join(" ");
    expect(logs).not.toContain(EMP);
    expect(logs).not.toContain(ORG);
    expect(logs).not.toContain("a".repeat(64));
  });
  it("materializes from the company template, or the default in the company language", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const template = {
      phases: [
        {
          id: "only",
          title: "Única fase",
          subtitle: "",
          steps: [{ id: 7001, title: "Firmar contrato", owner: "RRHH", offsetDays: -2 }],
        },
      ],
    };
    const { deps, calls } = fake({
      onboarding_materialize_due: {
        data: [
          {
            organization_id: ORG,
            employee_id: EMP,
            hire_date: "2027-01-04",
            template,
            locale: "es",
          },
          {
            organization_id: ORG,
            employee_id: BUD,
            hire_date: "2027-01-04",
            template: null,
            locale: "en",
          },
        ],
        error: null,
      },
    });
    await runOnboardingTick(deps, new Date("2027-01-01T13:09:00Z"));
    const mat = calls.find((c) => c.fn === "onboarding_materialize_checklists")!;
    const items = mat.args.p_items as {
      state: { phases: { title: string; steps: { id: number; title: string; due: string }[] }[] };
    }[];
    expect(items[0].state.phases).toHaveLength(1);
    expect(items[0].state.phases[0].steps[0]).toMatchObject({ id: 7001, due: "2027-01-02" });
    expect(items[1].state.phases[0].title).toBe("Phase 1 · Pre-boarding");
  });
});
