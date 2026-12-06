import { describe, expect, it } from "vitest";
import { checklistSteps, pulseRows } from "./service";

describe("pulseRows", () => {
  it("keeps only real invitations and whitelisted fields", () => {
    const rows = pulseRows([
      {
        employeeId: "e",
        pulses: [
          {
            invitationId: "i1",
            audience: "new_hire",
            offsetDays: 7,
            dueOn: "2026-01-08",
            status: "responded",
            sentAt: "2026-01-08T10:00:00Z",
            respondedAt: "2026-01-09T10:00:00Z",
            answers: { q: 1 },
            attention: true,
          },
          {
            invitationId: null,
            audience: "buddy",
            offsetDays: 30,
            dueOn: "2026-02-01",
            status: "scheduled",
          },
        ],
      },
    ]);
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]).sort()).toEqual(
      ["audience", "dueOn", "invitationId", "offsetDays", "respondedAt", "sentAt", "status"].sort(),
    );
  });
  it("tolerates garbage", () => {
    expect(pulseRows(null)).toEqual([]);
    expect(
      pulseRows([{ pulses: [{ invitationId: "x", audience: "evil", status: "sent" }] }]),
    ).toEqual([]);
  });
});

describe("checklistSteps", () => {
  it("returns done visible steps with doneOn, newest first", () => {
    const steps = checklistSteps({
      hiddenStepIds: [3],
      hiddenPhaseIds: ["p2"],
      phases: [
        {
          id: "p1",
          steps: [
            { id: 1, title: "Alta AFIP", done: true, doneOn: "2026-01-02" },
            { id: 2, title: "Notebook", done: true, doneOn: "2026-01-05" },
            { id: 3, title: "Oculto", done: true, doneOn: "2026-01-03" },
            { id: 4, title: "Sin fecha", done: true },
            { id: 5, title: "Pendiente", done: false, doneOn: "2026-01-01" },
          ],
        },
        { id: "p2", steps: [{ id: 6, title: "Fase oculta", done: true, doneOn: "2026-01-04" }] },
      ],
    });
    expect(steps.map((s) => s.title)).toEqual(["Notebook", "Alta AFIP"]);
  });
  it("does not repeat a step id found in two phases", () => {
    const steps = checklistSteps({
      phases: [
        { id: "a", steps: [{ id: 1, title: "Uno", done: true, doneOn: "2026-01-02" }] },
        { id: "b", steps: [{ id: 1, title: "Copia", done: true, doneOn: "2026-01-03" }] },
      ],
    });
    expect(steps.map((s) => s.id)).toEqual(["1"]);
  });
  it("tolerates garbage", () => {
    expect(checklistSteps(null)).toEqual([]);
    expect(checklistSteps({ phases: [null, { steps: "x" }] })).toEqual([]);
  });
});
