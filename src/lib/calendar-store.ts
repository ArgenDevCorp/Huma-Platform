// Events added by hand in Calendar. Stored locally and also read by the Summary page.
export type CustomEvent = {
  id: string;
  date: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  type: string;
  title: string;
  team?: string;
  person?: string;
};

const KEY = "huma-calendar-events";

export function readCustomEvents<T extends CustomEvent = CustomEvent>(): T[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as T[]) : [];
    // Migration: the "hire" event type used to be stored as "ingreso".
    return parsed.map((e) => (e.type === "ingreso" ? { ...e, type: "hire" } : e));
  } catch {
    return [];
  }
}

export function writeCustomEvents(events: CustomEvent[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(events));
  } catch {
    /* storage unavailable */
  }
}
