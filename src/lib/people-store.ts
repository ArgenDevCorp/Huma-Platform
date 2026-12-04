// Shared state for people's lifecycle + notifications.
// A single source of truth for Payroll → Onboarding → Offboarding → Documents.
import { useSyncExternalStore } from "react";
import { translate } from "@/lib/i18n";

export type LifecycleStage = "upcoming_hire" | "onboarding" | "active" | "offboarding" | "exited";

export type Notification = {
  id: string;
  kind: "sign" | "onboarding" | "offboarding" | "info";
  title: string;
  body: string;
  time: string;
  read: boolean;
  to?: string;
};

/** Person added from the Payroll/Records form. */
export type AddedPerson = {
  id: string; // employee file number, e.g. LG-0011
  name: string;
  role: string;
  dept: string;
  lead: string;
  modality: "Presencial" | "Híbrido" | "Remoto";
  joined: string; // ISO hire date
  contractType: string;
  workSchedule: string;
  email: string; // corporate
  firstName: string;
  lastName: string;
  docType: string;
  docNumber: string;
  cuil: string;
  birthday: string;
  nationality: string;
  country: string; // residence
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
  /** person id -> stage forced by user actions */
  overrides: Record<string, LifecycleStage>;
  /** people added from the shared form */
  addedPeople: AddedPerson[];
  /** names that started onboarding in this session */
  startedOnboarding: string[];
  /** names sent to offboarding in this session */
  startedOffboarding: string[];
  /** name -> exit date (ISO) chosen when processing the exit */
  exitDates: Record<string, string>;
  exitDetails: Record<string, ExitDetails>;
  /** exits cancelled in this session */
  cancelledExits: string[];
  /** historical people reactivated and sent straight to payroll */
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
      title: translate("payroll.notifications.demoSurveyTitle"),
      body: translate("payroll.notifications.demoSurveyBody"),
      time: translate("payroll.notifications.demoTime"),
      read: false,
      to: "/dashboard/surveys",
    },
    {
      id: "demo-checklist",
      kind: "onboarding",
      title: translate("payroll.notifications.demoChecklistTitle"),
      body: translate("payroll.notifications.demoChecklistBody"),
      time: translate("payroll.notifications.demoTime"),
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

/** Lifecycle stages used to be stored with Spanish ids. */
const LEGACY_STAGES: Record<string, LifecycleStage> = {
  proximo_ingreso: "upcoming_hire",
  en_onboarding: "onboarding",
  activo: "active",
  en_offboarding: "offboarding",
  baja: "exited",
};

/** Read-time migration for data saved before the code was moved to English names. */
function migrate(s: State): State {
  const overrides: Record<string, LifecycleStage> = {};
  for (const [k, v] of Object.entries(s.overrides ?? {})) overrides[k] = LEGACY_STAGES[v] ?? v;
  const addedPeople = (s.addedPeople ?? []).map((p) => {
    const legacy = p as AddedPerson & { jornada?: string };
    if (legacy.workSchedule !== undefined || legacy.jornada === undefined) return p;
    const { jornada, ...rest } = legacy;
    return { ...rest, workSchedule: jornada };
  });
  return { ...s, overrides, addedPeople };
}

function hydrate() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state = migrate({ ...initial, ...(JSON.parse(raw) as State) });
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
  return new Date().toLocaleTimeString(translate("payroll.locale"), {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function pushNotification(n: Omit<Notification, "id" | "time" | "read">) {
  setState((s) => ({
    ...s,
    notifications: [
      {
        ...n,
        id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        time: translate("payroll.notifications.todayAt", { time: nowLabel() }),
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
      overrides: { ...s.overrides, [person.id]: "onboarding", [person.name]: "onboarding" },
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
      title: translate("payroll.notifications.onboardingStartedTitle"),
      body: translate("payroll.notifications.onboardingStartedBody", { name: person.name }),
    });
  },

  startOffboarding(person: { id: string; name: string }, exitDate?: string, details?: ExitDetails) {
    setState((s) => ({
      ...s,
      overrides: { ...s.overrides, [person.id]: "offboarding", [person.name]: "offboarding" },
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
      title: translate("payroll.notifications.exitStartedTitle"),
      body: exitDate
        ? translate("payroll.notifications.exitStartedBodyWithDate", {
            name: person.name,
            date: exitDate,
          })
        : translate("payroll.notifications.exitStartedBody", { name: person.name }),
    });
  },

  /** Cancels an exit: the person becomes available again. */
  cancelExit(person: { id: string; name: string }) {
    setState((s) => {
      const { [person.name]: _drop, ...restDates } = s.exitDates;
      return {
        ...s,
        overrides: { ...s.overrides, [person.id]: "active", [person.name]: "active" },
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
      title: translate("payroll.notifications.exitCancelledTitle"),
      body: translate("payroll.notifications.exitCancelledBody", { name: person.name }),
    });
  },

  /** Reactivates a historical person, taking them straight to current Payroll. */
  reactivateToPayroll(person: { id: string; name: string }) {
    setState((s) => ({
      ...s,
      overrides: { ...s.overrides, [person.id]: "active", [person.name]: "active" },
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
      title: translate("payroll.notifications.reactivatedTitle"),
      body: translate("payroll.notifications.reactivatedBody", { name: person.name }),
    });
  },

  /** Next sequential employee file number (LG-00XX). */
  nextFileNumber(): string {
    const nums = state.addedPeople
      .map((p) => Number(p.id.replace(/\D/g, "")))
      .filter((n) => !Number.isNaN(n));
    const next = Math.max(10, ...nums) + 1;
    return `LG-${String(next).padStart(4, "0")}`;
  },

  /** New hire (or draft) from the shared Payroll/Records form. */
  addPerson(p: AddedPerson) {
    setState((s) => {
      const without = s.addedPeople.filter((x) => x.id !== p.id);
      const stage: LifecycleStage = p.draft
        ? "upcoming_hire"
        : p.joined > new Date().toISOString().slice(0, 10)
          ? "upcoming_hire"
          : "active";
      return {
        ...s,
        addedPeople: [...without, p],
        overrides: { ...s.overrides, [p.id]: stage, [p.name]: stage },
      };
    });
    if (!p.draft) {
      pushNotification({
        kind: "onboarding",
        title: translate("payroll.notifications.newHireTitle"),
        body: translate("payroll.notifications.newHireBody", { name: p.name, id: p.id }),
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
      title: translate("payroll.notifications.signedTitle", { recipient }),
      body: translate("payroll.notifications.signedBody", { recipient, doc: docName }),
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
