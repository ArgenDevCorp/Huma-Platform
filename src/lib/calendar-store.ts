// Eventos cargados a mano en Calendarios. Se guardan localmente y también los lee Resumen.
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
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

export function writeCustomEvents(events: CustomEvent[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(events));
  } catch {
    /* almacenamiento no disponible */
  }
}
