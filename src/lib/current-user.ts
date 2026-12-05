import type { ClientSession } from "@/lib/auth.functions";

// User currently using the platform, derived from the server session (see
// getSession in src/server/auth). `nickname` comes from the profile.
export type CurrentUser = { firstName: string; lastName: string; nickname?: string; role: string };

const EMPTY_USER: CurrentUser = { firstName: "", lastName: "", role: "" };

/** Builds the display user from the session and the active organization. */
export function currentUserFromSession(session: ClientSession | null): CurrentUser {
  if (!session) return EMPTY_USER;
  const membership =
    session.memberships.find((m) => m.organizationId === session.activeOrganizationId) ??
    session.memberships[0];
  const fallbackName = session.user.email.split("@")[0] ?? "";
  return {
    firstName: session.profile?.firstName || fallbackName,
    lastName: session.profile?.lastName ?? "",
    nickname: session.profile?.nickname ?? undefined,
    role: membership?.role ?? "",
  };
}

// The shell registers the session user here so components outside the route
// context (e.g. the home greeting) can read it synchronously.
let sessionUser: CurrentUser = EMPTY_USER;
export function setSessionUser(u: CurrentUser) {
  sessionUser = u;
}
export function readCurrentUser(): CurrentUser {
  return sessionUser;
}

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

/** How to greet: the nickname the person chose or, if none, a suggested one. */
export const greetingName = (u: CurrentUser) => u.nickname?.trim() || suggestNickname(u.firstName);
export const fullName = (u: CurrentUser) => `${u.firstName} ${u.lastName}`.trim();
export const initialsOf = (u: CurrentUser) =>
  `${u.firstName[0] ?? ""}${u.lastName[0] ?? ""}`.toUpperCase();
