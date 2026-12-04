import {
  employees,
  exits,
  exitExtras,
  personalEmails,
  upcomingHires,
  type Employee,
} from "@/lib/sample-data";
import { demoEmployees, demoExitExtras, demoExits, demoLeaving } from "@/lib/demo-roster";
import type { State } from "@/lib/people-store";

export type PayrollPerson = Employee & {
  personalEmail: string;
  exitDate: string;
  reason: string;
  exitType: string;
  rehireable: boolean | null;
  lifecycle: "Activo" | "En proceso de baja" | "Baja" | "Próximo ingreso";
};
export function isoDate(value: string) {
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(value)) return value.split("/").reverse().join("-");
  return value;
}

// Named people from sample-data + demo roster (demo-roster).
const ALL_EXITS = [...exits, ...demoExits];
const EXIT_EXTRAS: Record<
  string,
  { position: string; personalEmail: string; email: string } & Partial<
    (typeof demoExitExtras)[string]
  >
> = { ...exitExtras, ...demoExitExtras };

/** Were they on the payroll on that date? (already joined and not yet gone) */
export const activeOn = (p: PayrollPerson, date: string) =>
  p.lifecycle !== "Próximo ingreso" && p.joined <= date && (!p.exitDate || p.exitDate > date);

export function payrollModel(state: State, today: string) {
  const exitSeeds: Employee[] = ALL_EXITS.map((x) => {
    const e = EXIT_EXTRAS[x.id];
    return {
      id: x.id,
      name: x.name,
      dept: x.dept,
      joined: x.joined,
      role: e?.position ?? "—",
      country: e?.country ?? "—",
      office: e?.office ?? "—",
      status: "Baja" as const,
      birthday: e?.birthday ?? "",
      modality: e?.modality ?? "Remoto",
      lead: "—",
      email: e?.email ?? "",
      gender: e?.gender,
    };
  });
  const seeds: Employee[] = [
    ...employees,
    ...demoEmployees,
    ...upcomingHires,
    ...exitSeeds,
    ...state.addedPeople
      .filter((p) => !p.draft)
      .map((p) => ({ ...p, office: "—", status: "Activo" as const, gender: undefined })),
  ];
  const all: PayrollPerson[] = Array.from(new Map(seeds.map((p) => [p.id, p])).values()).map(
    (p) => {
      const stage = state.overrides[p.id] ?? state.overrides[p.name];
      const details = state.exitDetails?.[p.name];
      const leavingSeed = demoLeaving.find((x) => x.id === p.id);
      const seedExit =
        ALL_EXITS.find((x) => x.id === p.id) ??
        (leavingSeed
          ? { ...leavingSeed, name: p.name, dept: p.dept, joined: p.joined, tenure: "" }
          : undefined);
      const restored =
        stage !== "offboarding" &&
        stage !== "exited" &&
        (stage === "active" ||
          stage === "onboarding" ||
          state.reactivated.includes(p.name) ||
          state.cancelledExits.includes(p.name));
      const exitDate = restored
        ? ""
        : isoDate(
            details?.exitDate ??
              state.exitDates[p.name] ??
              seedExit?.exitDate ??
              (stage === "offboarding" || stage === "exited" ? today : ""),
          );
      const lifecycle = exitDate
        ? exitDate > today
          ? "En proceso de baja"
          : "Baja"
        : p.joined > today && stage !== "active" && !state.reactivated.includes(p.name)
          ? "Próximo ingreso"
          : "Activo";
      // Exit type: the one entered, the demo roster's or, if missing, inferred from the reason.
      const seedType =
        seedExit && !restored
          ? (EXIT_EXTRAS[p.id]?.type ??
            leavingSeed?.type ??
            (/desempeño|reestructuraci|fin de|despido/i.test(seedExit.reason)
              ? "Desvinculación"
              : "Renuncia"))
          : undefined;
      return {
        ...p,
        personalEmail:
          details?.personalEmail ??
          state.addedPeople.find((a) => a.id === p.id)?.personalEmail ??
          personalEmails[p.id] ??
          EXIT_EXTRAS[p.id]?.personalEmail ??
          "",
        exitDate,
        reason: details?.reason ?? (restored ? "" : (seedExit?.reason ?? "")),
        exitType: details?.type ?? seedType ?? "—",
        rehireable: details?.rehireable ?? null,
        lifecycle,
      };
    },
  );
  const active = all.filter(
    (p) => p.lifecycle === "Activo" || p.lifecycle === "En proceso de baja",
  );
  const upcoming = all.filter(
    (p) =>
      p.lifecycle === "Próximo ingreso" &&
      (state.overrides[p.id] ?? state.overrides[p.name]) !== "onboarding",
  );
  const leaving = all.filter((p) => p.exitDate);
  const historical = all.filter((p) => p.lifecycle !== "Próximo ingreso");
  // Headcount change versus the same day of the previous month, with the real people.
  const monthAgo = new Date(`${today}T12:00:00Z`);
  monthAgo.setUTCMonth(monthAgo.getUTCMonth() - 1);
  const activeMonthAgo = all.filter((p) => activeOn(p, monthAgo.toISOString().slice(0, 10))).length;
  return {
    all,
    active,
    upcoming,
    leaving,
    historical,
    counts: {
      active: active.length,
      exits: leaving.filter((p) => p.lifecycle === "Baja").length,
      historical: historical.length,
      delta: active.length - activeMonthAgo,
    },
  };
}
