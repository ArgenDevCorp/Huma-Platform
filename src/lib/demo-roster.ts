// Plantel de demostración: ~276 colaboradores activos y ~34 bajas desde 2024, generados
// con una semilla fija (siempre son los mismos). Junto con las personas con nombre de
// sample-data forman la nómina que usan Nómina, Legajos, Resumen y Analytics.
import type { Employee, Exit } from "@/lib/sample-data";

export type Gender = "Mujer" | "Hombre" | "No binario";
export type DemoExtras = {
  position: string;
  personalEmail: string;
  email: string;
  country: string;
  office: string;
  birthday: string;
  modality: Employee["modality"];
  gender: Gender;
  type: "Renuncia" | "Desvinculación";
};

// Generador pseudoaleatorio determinístico (mulberry32).
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(20261030);
const pick = <T>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
const weighted = <T>(xs: readonly (readonly [T, number])[]) => {
  const total = xs.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [v, w] of xs) {
    r -= w;
    if (r <= 0) return v;
  }
  return xs[xs.length - 1][0];
};
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const randomDate = (fromY: number, toISO: string) => {
  const start = Date.UTC(fromY, 0, 1);
  const end = Date.parse(toISO);
  return new Date(start + rand() * (end - start)).toISOString().slice(0, 10);
};
const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, ".");

const AREAS = [
  ["Ingeniería", 30],
  ["Ventas", 18],
  ["Operaciones", 12],
  ["Marketing", 10],
  ["Soporte", 8],
  ["Diseño", 7],
  ["Personas", 6],
  ["Analítica", 5],
  ["Finanzas", 4],
] as const;
const ROLES: Record<string, string[]> = {
  Ingeniería: [
    "Ingeniero/a Backend",
    "Ingeniero/a Frontend",
    "Ingeniero/a QA",
    "Ingeniero/a DevOps",
    "Tech Lead",
  ],
  Ventas: ["Ejecutivo/a de Ventas", "Account Manager", "SDR", "Gerente Comercial"],
  Operaciones: [
    "Analista de Operaciones",
    "Coordinador/a de Operaciones",
    "Especialista en Procesos",
  ],
  Marketing: ["Especialista de Marketing", "Content Strategist", "Analista de Performance"],
  Soporte: ["Agente de Soporte", "Especialista de Soporte", "Líder de Soporte"],
  Diseño: ["Diseñador/a de Producto", "Diseñador/a UX", "Diseñador/a Gráfico/a"],
  Personas: ["HR Partner", "People Analyst", "Reclutador/a"],
  Analítica: ["Analista de Datos", "Data Scientist"],
  Finanzas: ["Analista Contable", "Analista Financiero/a", "Tesorero/a"],
};
const COUNTRIES = [
  ["Argentina", "Buenos Aires", 40],
  ["México", "CDMX", 14],
  ["España", "Madrid", 12],
  ["Chile", "Santiago", 8],
  ["Colombia", "Bogotá", 8],
  ["Brasil", "São Paulo", 7],
  ["Uruguay", "Montevideo", 6],
  ["Perú", "Lima", 5],
] as const;
const FEMALE = [
  "Lucía",
  "Valentina",
  "Martina",
  "Sofía",
  "Camila",
  "Julieta",
  "Florencia",
  "Agustina",
  "Paula",
  "Carolina",
  "Daniela",
  "Mariana",
  "Victoria",
  "Natalia",
  "Gabriela",
  "Laura",
  "Andrea",
  "Romina",
  "Belén",
  "Micaela",
  "Renata",
  "Isabella",
  "Abril",
  "Milagros",
  "Josefina",
  "Clara",
  "Elena",
  "Ana",
  "Carla",
  "Inés",
];
const MALE = [
  "Juan",
  "Mateo",
  "Santiago",
  "Tomás",
  "Nicolás",
  "Martín",
  "Lucas",
  "Joaquín",
  "Facundo",
  "Gonzalo",
  "Diego",
  "Federico",
  "Pablo",
  "Agustín",
  "Bruno",
  "Ignacio",
  "Rodrigo",
  "Sebastián",
  "Maximiliano",
  "Emiliano",
  "Thiago",
  "Benjamín",
  "Franco",
  "Leandro",
  "Ramiro",
  "Andrés",
  "Javier",
  "Manuel",
  "Esteban",
  "Hernán",
];
const NB = ["Alex", "Sam", "Ariel", "Noa", "Dani"];
const LAST = [
  "González",
  "Rodríguez",
  "Gómez",
  "Fernández",
  "López",
  "Díaz",
  "Martínez",
  "Pérez",
  "García",
  "Sánchez",
  "Romero",
  "Sosa",
  "Álvarez",
  "Torres",
  "Ruiz",
  "Ramírez",
  "Flores",
  "Acosta",
  "Benítez",
  "Medina",
  "Herrera",
  "Suárez",
  "Aguirre",
  "Giménez",
  "Gutiérrez",
  "Pereyra",
  "Rojas",
  "Molina",
  "Castro",
  "Ortiz",
  "Silva",
  "Núñez",
  "Luna",
  "Juárez",
  "Cabrera",
  "Ríos",
  "Morales",
  "Godoy",
  "Moreno",
  "Ferreyra",
  "Vega",
  "Correa",
  "Quiroga",
  "Vargas",
  "Ledesma",
  "Méndez",
  "Paz",
  "Ibáñez",
  "Ponce",
  "Figueroa",
];
const MODALITIES = [
  ["Híbrido", 52],
  ["Remoto", 29],
  ["Presencial", 19],
] as const;
const VOLUNTARY = [
  "Mejor oferta externa",
  "Desarrollo profesional",
  "Motivos personales",
  "Cambio de rubro",
  "Mudanza",
];
const INVOLUNTARY = ["Desempeño", "Reestructuración", "Fin de contrato"];

const usedNames = new Set<string>();
function person(ref: string) {
  const gender = weighted([
    ["Mujer", 49],
    ["Hombre", 48],
    ["No binario", 3],
  ] as const) as Gender;
  let name = "";
  do {
    const first = gender === "Mujer" ? pick(FEMALE) : gender === "Hombre" ? pick(MALE) : pick(NB);
    name = `${first} ${pick(LAST)}`;
  } while (usedNames.has(name));
  usedNames.add(name);
  const dept = weighted(AREAS);
  const [country, office] = (() => {
    const c = weighted(COUNTRIES.map(([c, o, w]) => [[c, o] as const, w] as const));
    return c;
  })();
  const age = 22 + Math.floor(Math.pow(rand(), 1.6) * 36); // más gente joven que mayor
  const birthday = iso(2026 - age, 1 + Math.floor(rand() * 12), 1 + Math.floor(rand() * 28));
  const email = `${slug(name)}@huma.com`;
  return {
    ref,
    gender,
    name,
    dept,
    role: pick(ROLES[dept]),
    country,
    office,
    birthday,
    email,
    modality: weighted(MODALITIES) as Employee["modality"],
  };
}

// Ingresos con crecimiento: más contrataciones en los últimos años.
const HIRE_YEARS = [
  [2019, 5],
  [2020, 6],
  [2021, 9],
  [2022, 13],
  [2023, 17],
  [2024, 20],
  [2025, 19],
  [2026, 11],
] as const;
const LAST_DATE = "2026-10-20";
function hireDate() {
  const y = weighted(HIRE_YEARS);
  return y === 2026
    ? randomDate(2026, LAST_DATE)
    : iso(y, 1 + Math.floor(rand() * 12), 1 + Math.floor(rand() * 28));
}

const leadsByDept: Record<string, string> = {};

export const demoEmployees: (Employee & { gender: Gender })[] = Array.from(
  { length: 276 },
  (_, i) => {
    const p = person(`E-${2001 + i}`);
    const lead = leadsByDept[p.dept] ?? "—";
    leadsByDept[p.dept] ??= p.name;
    return {
      id: p.ref,
      name: p.name,
      role: p.role,
      dept: p.dept,
      country: p.country,
      office: p.office,
      status: "Activo" as const,
      joined: hireDate(),
      birthday: p.birthday,
      modality: p.modality,
      lead,
      email: p.email,
      gender: p.gender,
    };
  },
);

export const demoExitExtras: Record<string, DemoExtras> = {};

// Bajas en curso: su último día cae en las próximas semanas (relativo a hoy), así
// Offboarding siempre tiene procesos para seguir en la demo.
const inDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString("sv-SE");
};
export const demoLeaving: {
  id: string;
  exitDate: string;
  reason: string;
  type: "Renuncia" | "Desvinculación";
}[] = [
  { id: "E-2014", exitDate: inDays(9), reason: "Mejor oferta externa", type: "Renuncia" },
  { id: "E-2087", exitDate: inDays(16), reason: "Mudanza", type: "Renuncia" },
  { id: "E-2152", exitDate: inDays(24), reason: "Reestructuración", type: "Desvinculación" },
];

export const demoExits: Exit[] = Array.from({ length: 34 }, (_, i) => {
  const p = person(`X-${930 + i}`);
  const exitDate = randomDate(2024, LAST_DATE);
  // ~40% de las bajas ocurren en el primer año (rotación temprana).
  const early = rand() < 0.4;
  const daysBefore = early ? 20 + Math.floor(rand() * 330) : 365 + Math.floor(rand() * 365 * 5);
  const joined = new Date(Date.parse(exitDate) - daysBefore * 86400000).toISOString().slice(0, 10);
  const voluntary = rand() < 0.68;
  const reason = voluntary ? pick(VOLUNTARY) : pick(INVOLUNTARY);
  const months = Math.round(daysBefore / 30.4);
  demoExitExtras[p.ref] = {
    position: p.role,
    email: p.email,
    personalEmail: `${slug(p.name)}@gmail.com`,
    country: p.country,
    office: p.office,
    birthday: p.birthday,
    modality: p.modality,
    gender: p.gender,
    type: voluntary ? "Renuncia" : "Desvinculación",
  };
  return {
    id: p.ref,
    name: p.name,
    dept: p.dept,
    joined,
    exitDate,
    reason,
    tenure:
      months >= 12 ? `${Math.floor(months / 12)} años ${months % 12} meses` : `${months} meses`,
  };
});
