import { describe, expect, it } from "vitest";
import { dueState, groupTasksByHire, toPortalTasks } from "./tasks";

const row = (over: Record<string, unknown>) => ({
  employeeId: "h1",
  hireName: "Hugo Nuevo",
  hireDate: "2026-12-14",
  stepId: 1,
  title: "Preparar notebook",
  due: "2026-12-12",
  phase: "Antes del día 1",
  via: "person",
  area: "IT",
  ...over,
});

describe("toPortalTasks", () => {
  it("parses rows and drops malformed ones", () => {
    const out = toPortalTasks([
      row({}),
      row({ stepId: "x" }),
      row({ via: "boss" }),
      row({ employeeId: 3 }),
      null,
      row({ stepId: 2, due: "12/12/2026", area: "" }),
    ]);
    expect(out.map((t) => [t.stepId, t.due, t.area])).toEqual([
      [1, "2026-12-12", "IT"],
      [2, null, null],
    ]);
    expect(toPortalTasks({})).toEqual([]);
  });

  it("keeps the tasks of the direct manager (Líder de área steps)", () => {
    expect(toPortalTasks([row({ via: "manager", area: "Líder de área" })])[0].via).toBe("manager");
  });
});

describe("dueState", () => {
  it("overdue, today, within a week, later, none", () => {
    expect(dueState("2026-12-10", "2026-12-11")).toBe("overdue");
    expect(dueState("2026-12-11", "2026-12-11")).toBe("today");
    expect(dueState("2026-12-18", "2026-12-11")).toBe("soon");
    expect(dueState("2026-12-19", "2026-12-11")).toBe("later");
    expect(dueState(null, "2026-12-11")).toBe("none");
  });
});

describe("groupTasksByHire", () => {
  it("groups by hire; the hire with the most urgent task first", () => {
    const tasks = toPortalTasks([
      row({ employeeId: "h1", hireName: "Hugo", stepId: 2, due: "2026-12-20" }),
      row({ employeeId: "h2", hireName: "Ana", stepId: 1, due: "2026-12-15" }),
      row({ employeeId: "h1", hireName: "Hugo", stepId: 1, due: "2026-12-12" }),
      row({ employeeId: "h3", hireName: "Bea", stepId: 1, due: null }),
    ]);
    const groups = groupTasksByHire(tasks);
    expect(groups.map((g) => g.hireName)).toEqual(["Hugo", "Ana", "Bea"]);
    expect(groups[0].tasks.map((t) => t.stepId)).toEqual([1, 2]);
  });
});
