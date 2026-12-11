import { describe, expect, it } from "vitest";
import {
  checklistFor,
  checklistPending,
  checklistStats,
  isLeaderArea,
  isManagerStep,
  isStaleLifecycleError,
  markStepDone,
  offboardingChecklistFor,
  onboardingLifecycleButton,
  pendingStepCount,
  pendingAcross,
  selectionAfterFinish,
  stepResponsible,
  validIsoDate,
  validTask,
} from "@/lib/onboarding-model";
import { reorderTask } from "@/lib/task-order";

describe("checklistFor", () => {
  it("starts every hire's checklist with no completed steps", () => {
    const steps = checklistFor("2026-11-02").flatMap((p) => p.steps);
    expect(steps.length).toBeGreaterThan(0);
    expect(steps.every((s) => !s.done)).toBe(true);
  });

  it("dates steps relative to the hire date", () => {
    const steps = checklistFor("2026-11-02").flatMap((p) => p.steps);
    expect(steps.find((s) => s.id === 101)?.due).toBe("2026-10-30"); // 3 days before
    expect(steps.find((s) => s.id === 201)?.due).toBe("2026-11-02"); // day 1
  });

  it("returns independent copies for each hire", () => {
    const a = checklistFor("2026-11-02");
    const b = checklistFor("2026-11-02");
    a[0].steps[0].done = true;
    expect(b[0].steps[0].done).toBe(false);
  });
});

describe("offboardingChecklistFor", () => {
  it("dates steps around the last day and starts undone", () => {
    const steps = offboardingChecklistFor("2026-11-20").flatMap((p) => p.steps);
    expect(steps.every((s) => !s.done)).toBe(true);
    expect(steps.find((s) => s.id === 512)?.due).toBe("2026-11-20"); // revoke access on the last day
    expect(steps.find((s) => s.id === 523)?.due).toBe("2026-11-23");
  });
});

describe("checklistStats", () => {
  it("counts progress and the next pending step", () => {
    const phases = markStepDone(checklistFor("2026-11-02"), 101);
    const stats = checklistStats(phases);
    expect(stats.done).toBe(1);
    expect(stats.next?.id).toBe(102);
    expect(stats.progress).toBe(Math.round((1 / stats.total) * 100));
  });
});

describe("checklistPending", () => {
  it("buckets tasks into today, tomorrow and the week, ignoring later ones", () => {
    const tasks = checklistPending(checklistFor("2026-11-02"), "Ana", "2026-10-31");
    const byId = Object.fromEntries(tasks.map((t) => [t.id, t.bucket]));
    expect(byId[101]).toBe("today"); // overdue (30/10) counts as today
    expect(byId[103]).toBe("tomorrow"); // 01/11
    expect(byId[201]).toBe("week"); // 02/11
    expect(byId[401]).toBeUndefined(); // more than 7 days away
  });
});

describe("pendingAcross", () => {
  const people = [
    { id: "A", name: "Ana", phases: markStepDone(checklistFor("2026-11-02"), 101) },
    { id: "B", name: "Bruno", phases: checklistFor("2026-11-01") },
  ];
  const rows = pendingAcross(people, "2026-10-31");

  it("includes tasks from every person, sorted by due date", () => {
    expect(new Set(rows.map((r) => r.personId))).toEqual(new Set(["A", "B"]));
    const dues = rows.map((r) => r.task.due);
    expect([...dues].sort()).toEqual(dues);
  });

  it("gives each row a unique id even when people share step ids", () => {
    const ids = rows.map((r) => r.task.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("marks done only for the person who completed the step", () => {
    expect(rows.find((r) => r.personId === "A" && r.stepId === 101)?.done).toBe(true);
    expect(rows.find((r) => r.personId === "B" && r.stepId === 101)?.done).toBe(false);
  });
});

describe("stepResponsible (referente tasks)", () => {
  const step = { owner: "RR.HH. · Laura", assignee: null };
  it("keeps the stored owner for area / person tasks", () => {
    expect(stepResponsible(step, "Marta")).toBe("RR.HH. · Laura");
  });
  it("shows the hire's referente for referente tasks, resolved per person", () => {
    expect(stepResponsible({ ...step, assignee: "buddy" }, "Marta")).toBe("Marta");
    expect(stepResponsible({ ...step, assignee: "buddy" }, "Pablo")).toBe("Pablo");
  });
  it("says so when the hire has no referente yet", () => {
    expect(stepResponsible({ ...step, assignee: "buddy" }, null)).toBe("Referente (sin asignar)");
  });
  it("pendingAcross resolves the referente of each hire", () => {
    const phases = checklistFor("2026-11-02").map((p) => ({
      ...p,
      steps: p.steps.map((s) => (s.id === 101 ? { ...s, assignee: "buddy" as const } : s)),
    }));
    const rows = pendingAcross(
      [
        { id: "A", name: "Ana", phases, buddyName: "Marta" },
        { id: "B", name: "Bruno", phases, buddyName: null },
      ],
      "2026-10-31",
    );
    const owner = (id: string) =>
      rows.find((r) => r.personId === id && r.stepId === 101)?.task.owner;
    expect(owner("A")).toBe("Marta");
    expect(owner("B")).toBe("Referente (sin asignar)");
  });
});

describe("validTask / validIsoDate", () => {
  it("requires name, area and a real ISO date", () => {
    expect(validTask({ title: "Kit", area: "RRHH", due: "2026-11-02" })).toBe(true);
    expect(validTask({ title: " ", area: "RRHH", due: "2026-11-02" })).toBe(false);
    expect(validIsoDate("2026-02-30")).toBe(false);
    expect(validIsoDate("02/11/2026")).toBe(false);
  });
});

describe("reorderTask", () => {
  const steps = [{ id: 1 }, { id: 2 }, { id: 3 }];
  it("moves a task to the target position", () => {
    expect(reorderTask(steps, 3, 1).map((s) => s.id)).toEqual([3, 1, 2]);
    expect(reorderTask(steps, 1, 2).map((s) => s.id)).toEqual([2, 1, 3]);
  });
  it("ignores unknown ids", () => {
    expect(reorderTask(steps, 9, 1)).toBe(steps);
  });
});

describe("pendingStepCount (PL-01)", () => {
  it("counts undone steps, without hidden steps or hidden phases", () => {
    const phases = markStepDone(checklistFor("2026-11-02"), 101);
    expect(pendingStepCount(phases)).toBe(10);
    expect(pendingStepCount(phases, [102, 101])).toBe(9);
    expect(pendingStepCount(phases, [], ["pre"])).toBe(7);
    const all = phases.map((p) => ({ ...p, steps: p.steps.map((s) => ({ ...s, done: true })) }));
    expect(pendingStepCount(all)).toBe(0);
  });
});

describe("onboardingLifecycleButton (PL-01, PL-02)", () => {
  const today = "2026-11-10";
  it("offers start to upcoming hires at any date and finish from the hire date on", () => {
    expect(
      onboardingLifecycleButton({ stage: "upcoming_hire", joinedIso: "2026-11-01" }, today, true),
    ).toBe("start");
    expect(
      onboardingLifecycleButton({ stage: "upcoming_hire", joinedIso: "2026-12-01" }, today, true),
    ).toBe("start");
    expect(onboardingLifecycleButton({ stage: "onboarding", joinedIso: today }, today, true)).toBe(
      "finish",
    );
    expect(
      onboardingLifecycleButton({ stage: "onboarding", joinedIso: "2026-11-11" }, today, true),
    ).toBe("finishLater");
  });
  it("offers nothing without onboarding edit or for other stages", () => {
    expect(
      onboardingLifecycleButton({ stage: "onboarding", joinedIso: today }, today, false),
    ).toBeNull();
    expect(
      onboardingLifecycleButton({ stage: "active", joinedIso: today }, today, true),
    ).toBeNull();
  });
});

describe("selectionAfterFinish", () => {
  const list = [
    { id: "a", name: "Ana" },
    { id: "b", name: "Bruno" },
    { id: "c", name: "Carla" },
  ];
  it("selects the next hire when the finished one was selected", () => {
    expect(selectionAfterFinish(list, "b", "b", undefined)).toEqual({
      select: "c",
      clearLink: false,
    });
    expect(selectionAfterFinish(list, "c", "c", undefined)).toEqual({
      select: "b",
      clearLink: false,
    });
    expect(selectionAfterFinish([list[0]], "a", "a", undefined)).toEqual({
      select: "",
      clearLink: false,
    });
  });
  it("keeps the selection when someone else was finished", () => {
    expect(selectionAfterFinish(list, "a", "b", undefined)).toEqual({
      select: null,
      clearLink: false,
    });
  });
  it("drops a ?person= link to the finished person (by id or by name)", () => {
    expect(selectionAfterFinish(list, "b", "b", "b")).toEqual({ select: "c", clearLink: true });
    expect(selectionAfterFinish(list, "b", "b", "Bruno")).toEqual({
      select: "c",
      clearLink: true,
    });
    expect(selectionAfterFinish(list, "a", "b", "b")).toEqual({ select: null, clearLink: false });
  });
});

describe("isStaleLifecycleError", () => {
  it("refreshes on invalid_transition and not_found only", () => {
    expect(isStaleLifecycleError("invalid_transition")).toBe(true);
    expect(isStaleLifecycleError("not_found")).toBe(true);
    expect(isStaleLifecycleError("forbidden")).toBe(false);
  });
});

describe("leader steps go to the direct manager", () => {
  it("recognizes the leader label like the database (whole text, accents, Team lead)", () => {
    expect(isLeaderArea("Líder de área")).toBe(true);
    expect(isLeaderArea("  lider  de AREA ")).toBe(true);
    expect(isLeaderArea("Team lead")).toBe(true);
    expect(isLeaderArea("Líder de área / IT")).toBe(false);
    expect(isLeaderArea("Líder")).toBe(false);
    expect(isLeaderArea(undefined)).toBe(false);
  });
  it("a picked or typed person and the referente win over the label", () => {
    const step = { owner: "Líder de área", area: "Líder de área" };
    expect(isManagerStep(step)).toBe(true);
    expect(isManagerStep({ owner: "Líder de área" })).toBe(false); // area only, like the DB
    expect(isManagerStep({ ...step, personId: "p1", person: "Ana" })).toBe(false);
    expect(isManagerStep({ ...step, person: "Ana" })).toBe(false);
    expect(isManagerStep({ ...step, assignee: "buddy" })).toBe(false);
    expect(isManagerStep({ owner: "IT", area: "IT" })).toBe(false);
  });
  it("shows the manager's name, or that there is none", () => {
    const step = { owner: "Líder de área", area: "Líder de área" };
    expect(stepResponsible(step, null, "Mara Jefa")).toBe("Mara Jefa");
    expect(stepResponsible(step, null, null)).toBe("Jefe directo (sin asignar)");
    expect(stepResponsible(step, null)).toBe("Líder de área");
    expect(stepResponsible({ owner: "IT", area: "IT" }, null, "Mara Jefa")).toBe("IT");
  });
  it("the pending list names the manager per hire", () => {
    const phases = [
      {
        id: "p",
        title: "P",
        subtitle: "",
        steps: [
          {
            id: 1,
            title: "Reunión",
            done: false,
            owner: "Líder de área",
            area: "Líder de área",
            due: "2026-12-12",
          },
        ],
      },
    ];
    expect(checklistPending(phases, "Hugo", "2026-12-11", null, "Mara Jefa")[0].owner).toBe(
      "Mara Jefa",
    );
  });
});
