/**
 * Notifications (client-side in B2, design 6.1): same type and demo items the old
 * localStorage people store had, stored per organization under `huma-notifications:<organizationId>`.
 * Server persistence is deferred.
 */
import { useSyncExternalStore } from "react";
import { translate } from "@/lib/i18n";

export type Notification = {
  id: string;
  kind: "sign" | "onboarding" | "offboarding" | "info";
  title: string;
  body: string;
  time: string;
  read: boolean;
  to?: string;
};

const PREFIX = "huma-notifications:";

function demoNotifications(): Notification[] {
  return [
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
  ];
}

const EMPTY: Notification[] = [];
let scope: string | null = null;
let items: Notification[] = EMPTY;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function load(orgId: string): Notification[] {
  if (typeof window === "undefined") return demoNotifications();
  try {
    const raw = localStorage.getItem(PREFIX + orgId);
    if (raw) return JSON.parse(raw) as Notification[];
  } catch {}
  return demoNotifications();
}

function persist() {
  if (!scope || typeof window === "undefined") return;
  try {
    localStorage.setItem(PREFIX + scope, JSON.stringify(items));
  } catch {}
}

function update(fn: (list: Notification[]) => Notification[]) {
  items = fn(items);
  persist();
  emit();
}

/** Selects the organization whose notifications are shown. Idempotent. */
export function setNotificationScope(orgId: string | null) {
  if (orgId === scope) return;
  scope = orgId;
  items = orgId ? load(orgId) : EMPTY;
  emit();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useNotifications(): Notification[] {
  return useSyncExternalStore(
    subscribe,
    () => items,
    () => EMPTY,
  );
}

function nowLabel() {
  return new Date().toLocaleTimeString(translate("payroll.locale"), {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function push(n: Omit<Notification, "id" | "time" | "read">) {
  update((list) => [
    {
      ...n,
      id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      time: translate("payroll.notifications.todayAt", { time: nowLabel() }),
      read: false,
    },
    ...list,
  ]);
}

/** Same notifications (and i18n keys) the old peopleStore pushed. */
export const notify = {
  onboardingStarted(name: string) {
    push({
      kind: "onboarding",
      title: translate("payroll.notifications.onboardingStartedTitle"),
      body: translate("payroll.notifications.onboardingStartedBody", { name }),
    });
  },
  exitStarted(name: string, date?: string) {
    push({
      kind: "offboarding",
      title: translate("payroll.notifications.exitStartedTitle"),
      body: date
        ? translate("payroll.notifications.exitStartedBodyWithDate", { name, date })
        : translate("payroll.notifications.exitStartedBody", { name }),
    });
  },
  onboardingCompleted(name: string) {
    push({
      kind: "onboarding",
      title: translate("payroll.notifications.onboardingCompletedTitle"),
      body: translate("payroll.notifications.onboardingCompletedBody", { name }),
    });
  },
  hireCancelled(name: string) {
    push({
      kind: "info",
      title: translate("payroll.notifications.hireCancelledTitle"),
      body: translate("payroll.notifications.hireCancelledBody", { name }),
    });
  },
  hireReopened(name: string) {
    push({
      kind: "info",
      title: translate("payroll.notifications.hireReopenedTitle"),
      body: translate("payroll.notifications.hireReopenedBody", { name }),
    });
  },
  exitCancelled(name: string) {
    push({
      kind: "info",
      title: translate("payroll.notifications.exitCancelledTitle"),
      body: translate("payroll.notifications.exitCancelledBody", { name }),
    });
  },
  reactivated(name: string) {
    push({
      kind: "info",
      title: translate("payroll.notifications.reactivatedTitle"),
      body: translate("payroll.notifications.reactivatedBody", { name }),
    });
  },
  newHire(name: string, fileNumber: string) {
    push({
      kind: "onboarding",
      title: translate("payroll.notifications.newHireTitle"),
      body: translate("payroll.notifications.newHireBody", { name, id: fileNumber }),
    });
  },
  signed(recipient: string, doc: string) {
    push({
      kind: "sign",
      title: translate("payroll.notifications.signedTitle", { recipient }),
      body: translate("payroll.notifications.signedBody", { recipient, doc }),
    });
  },
};

export function markAllRead() {
  update((list) => list.map((n) => ({ ...n, read: true })));
}

export function markRead(id: string) {
  update((list) => list.map((n) => (n.id === id ? { ...n, read: true } : n)));
}

export function clear() {
  update(() => []);
}
