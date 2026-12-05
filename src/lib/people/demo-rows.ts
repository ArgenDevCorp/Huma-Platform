/**
 * Pure builder of the demo roster loaded by `scripts/seed-demo.ts` and used by tests.
 * Mirrors how the legacy `payrollModel` assembled its seeds. Never import this from client
 * code: it pulls the whole demo roster into the bundle.
 */
import {
  employees,
  exitExtras,
  exits,
  personalEmails,
  personnelRecords,
  upcomingHires,
} from "@/lib/demo-people";
import type { Employee } from "@/lib/sample-data";
import { demoEmployees, demoExitExtras, demoExits, demoLeaving } from "@/lib/demo-roster";
import { inferExitType } from "./exit-type";
import { fromLabel } from "./mapping";
import type { EmployeeStage, ExitStatus, ExitType, Gender, WorkModality } from "./types";

export type DemoRow = {
  externalRef: string;
  firstName: string;
  lastName: string;
  position: string | null;
  departmentName: string;
  country: string | null;
  city: string | null;
  modality: WorkModality;
  gender: Gender | null;
  birthDate: string | null;
  hireDate: string;
  workEmail: string | null;
  personalEmail: string | null;
  leadName: string | null;
  stage: EmployeeStage;
  exitDate: string | null;
  exit: { exitType: ExitType; reason: string; status: ExitStatus } | null;
  fileNumber: number | null;
};

/** "—", "" and whitespace mean "no value". */
function clean(value: string | null | undefined): string | null {
  const v = value?.trim();
  return v && v !== "—" ? v : null;
}

function splitName(name: string): { firstName: string; lastName: string } {
  const trimmed = name.trim();
  const i = trimmed.indexOf(" ");
  return i < 0
    ? { firstName: trimmed, lastName: "" }
    : { firstName: trimmed.slice(0, i), lastName: trimmed.slice(i + 1).trim() };
}

const presetFileNumbers = new Map(
  personnelRecords.map((r) => [r.name, Number(r.fileNumber.replace(/\D/g, ""))]),
);

function base(
  p: Pick<
    Employee,
    "id" | "name" | "role" | "dept" | "country" | "office" | "joined" | "birthday" | "modality"
  > & { lead?: string; email?: string; gender?: string },
  stage: EmployeeStage,
): DemoRow {
  return {
    externalRef: p.id,
    ...splitName(p.name),
    position: clean(p.role),
    departmentName: p.dept.trim(),
    country: clean(p.country),
    city: clean(p.office),
    modality: fromLabel.modality(p.modality) ?? "remote",
    gender: p.gender ? (fromLabel.employeeGender(p.gender) ?? null) : null,
    birthDate: clean(p.birthday),
    hireDate: p.joined,
    workEmail: clean(p.email)?.toLowerCase() ?? null,
    personalEmail: clean(personalEmails[p.id])?.toLowerCase() ?? null,
    leadName: clean(p.lead),
    stage,
    exitDate: null,
    exit: null,
    fileNumber: presetFileNumbers.get(p.name) ?? null,
  };
}

/** 329 rows in seed order: employees, demoEmployees, upcomingHires, exits, demoExits. */
export function buildDemoRows(): DemoRow[] {
  const leaving = new Map(demoLeaving.map((l) => [l.id, l]));
  const active = [...employees, ...demoEmployees].map((e) => {
    const row = base(e, "active");
    const l = leaving.get(e.id);
    if (!l) return row;
    return {
      ...row,
      stage: "offboarding" as const,
      exitDate: l.exitDate,
      exit: {
        exitType: fromLabel.exitType(l.type) ?? inferExitType(l.reason),
        reason: l.reason,
        status: "in_progress" as const,
      },
    };
  });
  const upcoming = upcomingHires.map((u) => base(u, "upcoming_hire"));
  const extras = { ...exitExtras, ...demoExitExtras } as Record<
    string,
    { position: string; personalEmail: string; email: string } & Partial<
      (typeof demoExitExtras)[string]
    >
  >;
  const exited = [...exits, ...demoExits].map((x): DemoRow => {
    const e = extras[x.id];
    const row = base(
      {
        id: x.id,
        name: x.name,
        dept: x.dept,
        joined: x.joined,
        role: e?.position ?? "—",
        country: e?.country ?? "—",
        office: e?.office ?? "—",
        birthday: e?.birthday ?? "",
        modality: e?.modality ?? "Remoto",
        email: e?.email ?? "",
        gender: e?.gender,
      },
      "exited",
    );
    return {
      ...row,
      personalEmail: clean(e?.personalEmail)?.toLowerCase() ?? null,
      exitDate: x.exitDate,
      exit: {
        exitType: (e?.type && fromLabel.exitType(e.type)) || inferExitType(x.reason),
        reason: x.reason,
        status: "completed",
      },
    };
  });
  return [...active, ...upcoming, ...exited];
}

/**
 * File numbers for rows about to be inserted (seed step 4): the preset 1…10 when free,
 * otherwise `max(taken) + 1…` in row order.
 */
export function planFileNumbers(rows: readonly DemoRow[], taken: Iterable<number>): number[] {
  const used = new Set(taken);
  const presets = new Set<number>();
  for (const r of rows) {
    if (r.fileNumber !== null && !used.has(r.fileNumber)) presets.add(r.fileNumber);
  }
  let next = Math.max(0, ...used, ...presets) + 1;
  return rows.map((r) => {
    if (r.fileNumber !== null && presets.has(r.fileNumber)) {
      presets.delete(r.fileNumber);
      used.add(r.fileNumber);
      return r.fileNumber;
    }
    const n = next++;
    used.add(n);
    return n;
  });
}

/** Manager per seed step 7: the unique person whose full name equals `leadName`, else null. */
export function resolveLead(
  leadName: string | null,
  byFullName: ReadonlyMap<string, readonly string[]>,
): string | null {
  if (!leadName) return null;
  const ids = byFullName.get(leadName);
  return ids && ids.length === 1 ? ids[0] : null;
}

/** `trim(first_name || ' ' || last_name)`, like the generated column. */
export function demoFullName(r: Pick<DemoRow, "firstName" | "lastName">): string {
  return `${r.firstName} ${r.lastName}`.trim();
}
