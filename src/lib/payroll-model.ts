import { employees, exits, exitExtras, personalEmails, upcomingHires, type Employee } from "@/lib/sample-data";
import type { State } from "@/lib/people-store";

export type PayrollPerson = Employee & { personalEmail: string; exitDate: string; reason: string; exitType: string; rehireable: boolean | null; lifecycle: "Activo" | "En proceso de baja" | "Baja" | "Próximo ingreso" };
export function isoDate(value: string) {
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(value)) return value.split("/").reverse().join("-");
  return value;
}
export function payrollModel(state: State, today: string) {
  const seeds: Employee[] = [...employees, ...upcomingHires, ...exits.map(x => ({ id: x.id, name: x.name, dept: x.dept, joined: x.joined, role: exitExtras[x.id]?.position ?? "—", country: "—", office: "—", status: "Baja" as const, birthday: "", modality: "Remoto" as const, lead: "—", email: exitExtras[x.id]?.email ?? "" })), ...state.addedPeople.filter(p => !p.draft).map(p => ({ ...p, office: "—", status: "Activo" as const }))];
  const all: PayrollPerson[] = Array.from(new Map(seeds.map(p => [p.id, p])).values()).map(p => {
    const stage = state.overrides[p.id] ?? state.overrides[p.name];
    const details = state.exitDetails?.[p.name];
    const seedExit = exits.find(x => x.id === p.id);
    const restored = stage !== 'en_offboarding' && stage !== 'baja' && (stage === "activo" || stage === "en_onboarding" || state.reactivated.includes(p.name) || state.cancelledExits.includes(p.name));
    const exitDate = restored ? "" : isoDate(details?.exitDate ?? state.exitDates[p.name] ?? seedExit?.exitDate ?? (stage === "en_offboarding" || stage === "baja" ? today : ""));
    const lifecycle = exitDate ? exitDate > today ? "En proceso de baja" : "Baja" : p.joined > today && stage !== 'activo' && !state.reactivated.includes(p.name) ? "Próximo ingreso" : "Activo";
    return { ...p, personalEmail: details?.personalEmail ?? state.addedPeople.find(a => a.id === p.id)?.personalEmail ?? personalEmails[p.id] ?? exitExtras[p.id]?.personalEmail ?? "", exitDate, reason: details?.reason ?? seedExit?.reason ?? "", exitType: details?.type ?? "—", rehireable: details?.rehireable ?? null, lifecycle };
  });
  const active = all.filter(p => p.lifecycle === "Activo" || p.lifecycle === "En proceso de baja");
  const upcoming = all.filter(p => p.lifecycle === "Próximo ingreso" && (state.overrides[p.id] ?? state.overrides[p.name]) !== "en_onboarding");
  const leaving = all.filter(p => p.exitDate);
  const historical = all.filter(p => p.lifecycle !== "Próximo ingreso");
  const baseline = employees.length;
  return { all, active, upcoming, leaving, historical, counts: { active: 276 + active.length, exits: 33 + leaving.filter(p => p.lifecycle === "Baja").length, historical: 309 + historical.length, delta: 3 + active.length - baseline } };
}