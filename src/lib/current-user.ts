// Usuario que está usando la plataforma. Hasta que haya cuentas reales es la persona de la
// demo; cuando se creen usuarios se les va a pedir el apodo y se guarda en `nickname`.
export type CurrentUser = { firstName: string; lastName: string; nickname?: string; role: string };

const KEY = "huma-current-user";
const DEMO_USER: CurrentUser = { firstName: "Sofía", lastName: "Almeida", role: "HR Partner" };

// Apodos habituales en Argentina para sugerir uno cuando la persona no cargó el suyo.
const NICKNAMES: Record<string, string> = {
  sofia: "Sofi",
  valentina: "Vale",
  florencia: "Flor",
  agustina: "Agus",
  agustin: "Agus",
  camila: "Cami",
  martina: "Marti",
  micaela: "Mica",
  daniela: "Dani",
  daniel: "Dani",
  gabriela: "Gabi",
  gabriel: "Gabi",
  victoria: "Vicky",
  carolina: "Caro",
  natalia: "Nati",
  romina: "Romi",
  constanza: "Coni",
  antonella: "Anto",
  milagros: "Mili",
  josefina: "Jose",
  mariana: "Mari",
  alejandra: "Ale",
  alejandro: "Ale",
  nicolas: "Nico",
  santiago: "Santi",
  federico: "Fede",
  ignacio: "Nacho",
  francisco: "Fran",
  sebastian: "Seba",
  gonzalo: "Gonza",
  tomas: "Tomi",
  maximiliano: "Maxi",
  facundo: "Facu",
  joaquin: "Joaco",
  bautista: "Bauti",
  emiliano: "Emi",
  rodrigo: "Rodri",
  leandro: "Lean",
  guillermo: "Guille",
  lucia: "Lu",
  belen: "Belu",
  julieta: "Juli",
  paula: "Pau",
  isabella: "Isa",
  renata: "Rena",
  benjamin: "Benja",
  matias: "Mati",
  mateo: "Teo",
};
const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Apodo sugerido a partir del nombre (sin apellido). */
export const suggestNickname = (firstName: string) =>
  NICKNAMES[plain(firstName.split(" ")[0])] ?? firstName.split(" ")[0];

export function readCurrentUser(): CurrentUser {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEMO_USER, ...(JSON.parse(raw) as Partial<CurrentUser>) };
  } catch {
    /* sin almacenamiento */
  }
  return DEMO_USER;
}
export function writeCurrentUser(u: CurrentUser) {
  try {
    localStorage.setItem(KEY, JSON.stringify(u));
  } catch {
    /* sin almacenamiento */
  }
}

/** Cómo saludar: el apodo que eligió la persona o, si no hay, uno sugerido. */
export const greetingName = (u: CurrentUser) => u.nickname?.trim() || suggestNickname(u.firstName);
export const fullName = (u: CurrentUser) => `${u.firstName} ${u.lastName}`.trim();
export const initialsOf = (u: CurrentUser) =>
  `${u.firstName[0] ?? ""}${u.lastName[0] ?? ""}`.toUpperCase();
