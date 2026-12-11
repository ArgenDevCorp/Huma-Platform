/**
 * "Mis pendientes" (employee portal): onboarding checklist steps whose responsible is the
 * employee (picked as person, member of the area, referente of the hire, or the hire's direct
 * manager for the "Líder de área" steps). The database
 * decides what is theirs (portal_my_onboarding_tasks); these helpers only parse and group.
 */

export type PortalTaskVia = "person" | "area" | "buddy" | "manager";

export type PortalOnboardingTask = {
  /** The new hire whose checklist has the step. */
  employeeId: string;
  hireName: string;
  hireDate: string;
  stepId: number;
  title: string;
  due: string | null;
  phase: string;
  via: PortalTaskVia;
  area: string | null;
};

const VIAS: readonly PortalTaskVia[] = ["person", "area", "buddy", "manager"];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** RPC rows → tasks (anything malformed is dropped). */
export function toPortalTasks(raw: unknown): PortalOnboardingTask[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r): PortalOnboardingTask[] => {
    if (!r || typeof r !== "object") return [];
    const o = r as Record<string, unknown>;
    const stepId = Number(o.stepId);
    const via = VIAS.find((v) => v === o.via);
    if (typeof o.employeeId !== "string" || !Number.isSafeInteger(stepId) || !via) return [];
    return [
      {
        employeeId: o.employeeId,
        hireName: typeof o.hireName === "string" ? o.hireName : "",
        hireDate: typeof o.hireDate === "string" ? o.hireDate : "",
        stepId,
        title: typeof o.title === "string" ? o.title : "",
        due: typeof o.due === "string" && ISO.test(o.due) ? o.due : null,
        phase: typeof o.phase === "string" ? o.phase : "",
        via,
        area: typeof o.area === "string" && o.area ? o.area : null,
      },
    ];
  });
}

export type DueState = "overdue" | "today" | "soon" | "later" | "none";

/** Due state against the organization's today (ISO dates compare as text). */
export function dueState(due: string | null, today: string): DueState {
  if (!due) return "none";
  if (due < today) return "overdue";
  if (due === today) return "today";
  const soon = new Date(`${today}T12:00:00Z`);
  soon.setUTCDate(soon.getUTCDate() + 7);
  return due <= soon.toISOString().slice(0, 10) ? "soon" : "later";
}

/** Tasks grouped by new hire, hires ordered by their most urgent task. */
export function groupTasksByHire(
  tasks: readonly PortalOnboardingTask[],
): { employeeId: string; hireName: string; hireDate: string; tasks: PortalOnboardingTask[] }[] {
  const groups = new Map<
    string,
    { employeeId: string; hireName: string; hireDate: string; tasks: PortalOnboardingTask[] }
  >();
  for (const t of tasks) {
    const g = groups.get(t.employeeId) ?? {
      employeeId: t.employeeId,
      hireName: t.hireName,
      hireDate: t.hireDate,
      tasks: [],
    };
    g.tasks.push(t);
    groups.set(t.employeeId, g);
  }
  const firstDue = (g: { tasks: PortalOnboardingTask[] }) =>
    g.tasks.reduce((m, t) => (t.due && t.due < m ? t.due : m), "9999-12-31");
  return [...groups.values()]
    .map((g) => ({
      ...g,
      tasks: [...g.tasks].sort(
        (a, b) =>
          (a.due ?? "9999-12-31").localeCompare(b.due ?? "9999-12-31") || a.stepId - b.stepId,
      ),
    }))
    .sort(
      (a, b) =>
        firstDue(a).localeCompare(firstDue(b)) || a.hireName.localeCompare(b.hireName, "es"),
    );
}
