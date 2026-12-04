// User currently using the platform. Until there are real accounts it is the demo
// person; when users are created they will be asked for a nickname, stored in `nickname`.
export type CurrentUser = { firstName: string; lastName: string; nickname?: string; role: string };

const KEY = "huma-current-user";
const DEMO_USER: CurrentUser = { firstName: "Sofía", lastName: "Almeida", role: "HR Partner" };

// Common Argentine nicknames, to suggest one when the person has not entered their own.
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

/** Nickname suggested from the first name (without last name). */
export const suggestNickname = (firstName: string) =>
  NICKNAMES[plain(firstName.split(" ")[0])] ?? firstName.split(" ")[0];

export function readCurrentUser(): CurrentUser {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEMO_USER, ...(JSON.parse(raw) as Partial<CurrentUser>) };
  } catch {
    /* no storage */
  }
  return DEMO_USER;
}
export function writeCurrentUser(u: CurrentUser) {
  try {
    localStorage.setItem(KEY, JSON.stringify(u));
  } catch {
    /* no storage */
  }
}

/** How to greet: the nickname the person chose or, if none, a suggested one. */
export const greetingName = (u: CurrentUser) => u.nickname?.trim() || suggestNickname(u.firstName);
export const fullName = (u: CurrentUser) => `${u.firstName} ${u.lastName}`.trim();
export const initialsOf = (u: CurrentUser) =>
  `${u.firstName[0] ?? ""}${u.lastName[0] ?? ""}`.toUpperCase();
