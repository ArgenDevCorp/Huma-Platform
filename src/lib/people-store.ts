// Estado compartido del ciclo de vida de las personas + notificaciones.
// Un único origen de verdad para Nómina → Onboarding → Offboarding → Documentos.
import { useSyncExternalStore } from "react";

export type LifecycleStage = "proximo_ingreso" | "en_onboarding" | "activo" | "en_offboarding" | "baja";

export type Notification = {
  id: string;
  kind: "sign" | "onboarding" | "offboarding" | "info";
  title: string;
  body: string;
  time: string;
  read: boolean;
};

type State = {
  /** id de persona -> etapa forzada por acciones del usuario */
  overrides: Record<string, LifecycleStage>;
  /** nombres que iniciaron onboarding en esta sesión */
  startedOnboarding: string[];
  /** nombres enviados a offboarding en esta sesión */
  startedOffboarding: string[];
  /** nombre -> fecha de egreso (ISO) elegida al dar de baja */
  exitDates: Record<string, string>;
  /** bajas canceladas en esta sesión */
  cancelledExits: string[];
  /** personas históricas reactivadas y enviadas directo a nómina */
  reactivated: string[];
  notifications: Notification[];
};

const KEY = "huma-people-store";

const initial: State = {
  overrides: {},
  startedOnboarding: [],
  startedOffboarding: [],
  exitDates: {},
  cancelledExits: [],
  reactivated: [],
  notifications: [],
};

let state: State = initial;
let hydrated = false;
const listeners = new Set<() => void>();

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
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
  return () => { listeners.delete(l); };
}

function nowLabel() {
  return new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
}

function pushNotification(n: Omit<Notification, "id" | "time" | "read">) {
  setState((s) => ({
    ...s,
    notifications: [
      { ...n, id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, time: `Hoy, ${nowLabel()}`, read: false },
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
      overrides: { ...s.overrides, [person.id]: "en_onboarding" },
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

  startOffboarding(person: { id: string; name: string }) {
    setState((s) => ({
      ...s,
      overrides: { ...s.overrides, [person.id]: "en_offboarding" },
      startedOffboarding: s.startedOffboarding.includes(person.name)
        ? s.startedOffboarding
        : [...s.startedOffboarding, person.name],
    }));
    pushNotification({
      kind: "offboarding",
      title: "Baja iniciada",
      body: `${person.name} fue enviado al flujo de Offboarding.`,
    });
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
    setState((s) => ({ ...s, notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)) }));
  },
  clearNotifications() {
    setState((s) => ({ ...s, notifications: [] }));
  },
};

export function usePeopleStore(): State {
  return useSyncExternalStore(subscribe, () => state, () => initial);
}
