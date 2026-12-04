// Estado compartido del ciclo de vida de las personas + notificaciones.
// Un único origen de verdad para Nómina → Onboarding → Offboarding → Documentos.
import { useSyncExternalStore } from "react";

export type LifecycleStage =
  | "proximo_ingreso"
  | "en_onboarding"
  | "activo"
  | "en_offboarding"
  | "baja";

export type Notification = {
  id: string;
  kind: "sign" | "onboarding" | "offboarding" | "info";
  title: string;
  body: string;
  time: string;
  read: boolean;
  to?: string;
};

/** Persona dada de alta desde el formulario Nómina/Legajos. */
export type AddedPerson = {
  id: string; // n° de legajo, ej. LG-0011
  name: string;
  role: string;
  dept: string;
  lead: string;
  modality: "Presencial" | "Híbrido" | "Remoto";
  joined: string; // fecha de ingreso ISO
  contractType: string;
  jornada: string;
  email: string; // corporativo
  firstName: string;
  lastName: string;
  docType: string;
  docNumber: string;
  cuil: string;
  birthday: string;
  nationality: string;
  country: string; // residencia
  gender: string;
  phone: string;
  personalEmail: string;
  hasChildren: boolean;
  childrenCount?: number;
  nativeLanguage: string;
  secondaryLanguages: string[];
  hasUniversity: boolean;
  career?: string;
  emergency: { name: string; relation: string; phone: string }[];
  selfComplete: boolean;
  preboardingToken?: string;
  draft: boolean;
  draftDocs?: { name: string; category: string }[];
};

export type ExitDetails = {
  exitDate: string;
  type: "Renuncia" | "Desvinculación";
  reason: string;
  personalEmail: string;
  rehireable: boolean;
};
export type State = {
  /** id de persona -> etapa forzada por acciones del usuario */
  overrides: Record<string, LifecycleStage>;
  /** personas dadas de alta desde el formulario compartido */
  addedPeople: AddedPerson[];
  /** nombres que iniciaron onboarding en esta sesión */
  startedOnboarding: string[];
  /** nombres enviados a offboarding en esta sesión */
  startedOffboarding: string[];
  /** nombre -> fecha de egreso (ISO) elegida al dar de baja */
  exitDates: Record<string, string>;
  exitDetails: Record<string, ExitDetails>;
  /** bajas canceladas en esta sesión */
  cancelledExits: string[];
  /** personas históricas reactivadas y enviadas directo a nómina */
  reactivated: string[];
  notifications: Notification[];
  preboardingLinks: Record<string, { personId: string; personName: string }>;
};

const KEY = "huma-people-store";

const initial: State = {
  overrides: {},
  addedPeople: [],
  startedOnboarding: [],
  startedOffboarding: [],
  exitDates: {},
  exitDetails: {},
  cancelledExits: [],
  reactivated: [],
  notifications: [
    {
      id: "demo-survey",
      kind: "info",
      title: "Encuesta pendiente",
      body: "Hay una encuesta pendiente para responder.",
      time: "Demostración",
      read: false,
      to: "/dashboard/surveys",
    },
    {
      id: "demo-checklist",
      kind: "onboarding",
      title: "Checklist de incorporación",
      body: "Revisá las tareas de los próximos ingresos.",
      time: "Demostración",
      read: false,
      to: "/dashboard/onboarding",
    },
  ],
  preboardingLinks: {},
};

let state: State = initial;
let hydrated = false;
const listeners = new Set<() => void>();

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
}

function emit() {
  listeners.forEach((l) => l());
}

function hydrate() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state = { ...initial, ...(JSON.parse(raw) as State) };
  } catch {}
}

function setState(fn: (s: State) => State) {
  state = fn(state);
  persist();
  emit();
}

function subscribe(l: () => void) {
  hydrate();
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

function nowLabel() {
  return new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
}

function pushNotification(n: Omit<Notification, "id" | "time" | "read">) {
  setState((s) => ({
    ...s,
    notifications: [
      {
        ...n,
        id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        time: `Hoy, ${nowLabel()}`,
        read: false,
      },
      ...s.notifications,
    ],
  }));
}

export const peopleStore = {
  subscribe,
  get: () => state,

  startOnboarding(person: { id: string; name: string }) {
    setState((s) => ({
      ...s,
      overrides: { ...s.overrides, [person.id]: "en_onboarding", [person.name]: "en_onboarding" },
      exitDates: Object.fromEntries(
        Object.entries(s.exitDates).filter(([name]) => name !== person.name),
      ),
      exitDetails: Object.fromEntries(
        Object.entries(s.exitDetails).filter(([name]) => name !== person.name),
      ),
      startedOffboarding: s.startedOffboarding.filter((n) => n !== person.name),
      startedOnboarding: s.startedOnboarding.includes(person.name)
        ? s.startedOnboarding
        : [...s.startedOnboarding, person.name],
    }));
    pushNotification({
      kind: "onboarding",
      title: "Onboarding iniciado",
      body: `${person.name} pasó a “Colaboradores en proceso de onboarding”.`,
    });
  },

  startOffboarding(person: { id: string; name: string }, exitDate?: string, details?: ExitDetails) {
    setState((s) => ({
      ...s,
      overrides: { ...s.overrides, [person.id]: "en_offboarding", [person.name]: "en_offboarding" },
      reactivated: s.reactivated.filter((n) => n !== person.name),
      startedOnboarding: s.startedOnboarding.filter((n) => n !== person.name),
      cancelledExits: s.cancelledExits.filter((n) => n !== person.name),
      exitDates: {
        ...s.exitDates,
        [person.name]: exitDate ?? details?.exitDate ?? new Date().toLocaleDateString("sv-SE"),
      },
      exitDetails: details ? { ...s.exitDetails, [person.name]: details } : s.exitDetails,
      startedOffboarding: s.startedOffboarding.includes(person.name)
        ? s.startedOffboarding
        : [...s.startedOffboarding, person.name],
    }));
    pushNotification({
      kind: "offboarding",
      title: "Baja iniciada",
      body: exitDate
        ? `${person.name} fue enviado al flujo de Offboarding. Fecha de egreso: ${exitDate}.`
        : `${person.name} fue enviado al flujo de Offboarding.`,
    });
  },

  /** Cancela una baja: la persona vuelve a estar disponible. */
  cancelExit(person: { id: string; name: string }) {
    setState((s) => {
      const { [person.name]: _drop, ...restDates } = s.exitDates;
      return {
        ...s,
        overrides: { ...s.overrides, [person.id]: "activo", [person.name]: "activo" },
        exitDates: restDates,
        exitDetails: Object.fromEntries(
          Object.entries(s.exitDetails).filter(([name]) => name !== person.name),
        ),
        startedOffboarding: s.startedOffboarding.filter((n) => n !== person.name),
        cancelledExits: s.cancelledExits.includes(person.name)
          ? s.cancelledExits
          : [...s.cancelledExits, person.name],
      };
    });
    pushNotification({
      kind: "info",
      title: "Baja cancelada",
      body: `Se canceló la baja de ${person.name}.`,
    });
  },

  /** Reactiva una persona histórica llevándola directo a Nómina actual. */
  reactivateToPayroll(person: { id: string; name: string }) {
    setState((s) => ({
      ...s,
      overrides: { ...s.overrides, [person.id]: "activo", [person.name]: "activo" },
      exitDates: Object.fromEntries(
        Object.entries(s.exitDates).filter(([name]) => name !== person.name),
      ),
      exitDetails: Object.fromEntries(
        Object.entries(s.exitDetails).filter(([name]) => name !== person.name),
      ),
      startedOnboarding: s.startedOnboarding.filter((n) => n !== person.name),
      startedOffboarding: s.startedOffboarding.filter((n) => n !== person.name),
      reactivated: s.reactivated.includes(person.name)
        ? s.reactivated
        : [...s.reactivated, person.name],
    }));
    pushNotification({
      kind: "info",
      title: "Colaborador reactivado",
      body: `${person.name} volvió a Colaboradores actuales sin proceso de onboarding.`,
    });
  },

  /** Siguiente n° de legajo correlativo (LG-00XX). */
  nextLegajo(): string {
    const nums = state.addedPeople
      .map((p) => Number(p.id.replace(/\D/g, "")))
      .filter((n) => !Number.isNaN(n));
    const next = Math.max(10, ...nums) + 1;
    return `LG-${String(next).padStart(4, "0")}`;
  },

  /** Alta nueva (o borrador) desde el formulario compartido Nómina/Legajos. */
  addPerson(p: AddedPerson) {
    setState((s) => {
      const without = s.addedPeople.filter((x) => x.id !== p.id);
      const stage: LifecycleStage = p.draft
        ? "proximo_ingreso"
        : p.joined > new Date().toISOString().slice(0, 10)
          ? "proximo_ingreso"
          : "activo";
      return {
        ...s,
        addedPeople: [...without, p],
        overrides: { ...s.overrides, [p.id]: stage, [p.name]: stage },
      };
    });
    if (!p.draft) {
      pushNotification({
        kind: "onboarding",
        title: "Nuevo colaborador",
        body: `${p.name} fue dado de alta · Legajo ${p.id}.`,
      });
    }
  },

  removeDraft(id: string) {
    setState((s) => ({
      ...s,
      addedPeople: s.addedPeople.filter((x) => !(x.id === id && x.draft)),
    }));
  },

  preboardingLink(person: { id: string; name: string; preboardingToken?: string }) {
    const existing = Object.entries(state.preboardingLinks).find(
      ([, p]) => p.personId === person.id,
    )?.[0];
    const token = existing ?? person.preboardingToken ?? `pb-${crypto.randomUUID()}`;
    setState((s) => ({
      ...s,
      preboardingLinks: {
        ...s.preboardingLinks,
        [token]: { personId: person.id, personName: person.name },
      },
    }));
    return token;
  },

  notifySigned(recipient: string, docName: string) {
    pushNotification({
      kind: "sign",
      title: `${recipient} firmó el documento`,
      body: `📄 ${recipient} firmó “${docName}”. El documento se guardó automáticamente en su Legajo.`,
    });
  },

  markAllRead() {
    setState((s) => ({ ...s, notifications: s.notifications.map((n) => ({ ...n, read: true })) }));
  },
  markRead(id: string) {
    setState((s) => ({
      ...s,
      notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
  },
  clearNotifications() {
    setState((s) => ({ ...s, notifications: [] }));
  },
};

export function usePeopleStore(): State {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => initial,
  );
}
