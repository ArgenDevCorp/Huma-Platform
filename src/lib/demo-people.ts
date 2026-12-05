/**
 * People seeds of the demo organization (named employees, exits, upcoming hires and the ten
 * preset records). Only `src/lib/people/demo-rows.ts` (seed script and test fixtures) reads
 * this file; app code gets people from the database.
 */
import type { Employee, Exit } from "@/lib/sample-data";

export const employees: Employee[] = [
  {
    id: "E-1042",
    name: "Ana Martínez",
    role: "Diseñadora de Producto",
    dept: "Diseño",
    country: "España",
    office: "Madrid",
    status: "Activo",
    joined: "2023-04-12",
    birthday: "1992-06-04",
    modality: "Híbrido",
    lead: "Priya Shah",
    email: "ana.martinez@huma.com",
    gender: "Mujer",
  },
  {
    id: "E-1043",
    name: "Lucas Pereira",
    role: "Ingeniero Backend",
    dept: "Ingeniería",
    country: "Argentina",
    office: "Buenos Aires",
    status: "Activo",
    joined: "2022-11-03",
    birthday: "1989-06-12",
    modality: "Remoto",
    lead: "Noah Becker",
    email: "lucas.pereira@huma.com",
    gender: "Hombre",
  },
  {
    id: "E-1044",
    name: "Sofía Almeida",
    role: "HR Partner",
    dept: "Personas",
    country: "Portugal",
    office: "Lisboa",
    status: "Onboarding",
    joined: "2025-05-02",
    birthday: "1995-07-20",
    modality: "Híbrido",
    lead: "Florencia Méndez",
    email: "sofia.almeida@huma.com",
    gender: "Mujer",
  },
  {
    id: "E-1045",
    name: "Liam Carter",
    role: "Ejecutivo de Ventas",
    dept: "Ventas",
    country: "EE.UU.",
    office: "Nueva York",
    status: "Activo",
    joined: "2024-01-19",
    birthday: "1990-06-28",
    modality: "Presencial",
    lead: "Mateo Rivera",
    email: "liam.carter@huma.com",
    gender: "Hombre",
  },
  {
    id: "E-1046",
    name: "Yuki Tanaka",
    role: "Analista de Datos",
    dept: "Analítica",
    country: "Japón",
    office: "Tokio",
    status: "Activo",
    joined: "2024-09-23",
    birthday: "1993-08-02",
    modality: "Remoto",
    lead: "Priya Shah",
    email: "yuki.tanaka@huma.com",
    gender: "Mujer",
  },
  {
    id: "E-1047",
    name: "Mateo Rivera",
    role: "Líder de Soporte",
    dept: "Soporte",
    country: "México",
    office: "CDMX",
    status: "Activo",
    joined: "2021-06-10",
    birthday: "1987-06-18",
    modality: "Híbrido",
    lead: "Florencia Méndez",
    email: "mateo.rivera@huma.com",
    gender: "Hombre",
  },
  {
    id: "E-1048",
    name: "Priya Shah",
    role: "Gerente de Marketing",
    dept: "Marketing",
    country: "Reino Unido",
    office: "Londres",
    status: "Activo",
    joined: "2023-08-14",
    birthday: "1991-07-05",
    modality: "Presencial",
    lead: "Florencia Méndez",
    email: "priya.shah@huma.com",
    gender: "Mujer",
  },
  {
    id: "E-1049",
    name: "Noah Becker",
    role: "Ingeniero DevOps",
    dept: "Ingeniería",
    country: "Alemania",
    office: "Berlín",
    status: "Onboarding",
    joined: "2025-05-15",
    birthday: "1994-06-22",
    modality: "Remoto",
    lead: "Lucas Pereira",
    email: "noah.becker@huma.com",
    gender: "Hombre",
  },
  {
    id: "E-1050",
    name: "Camila Torres",
    role: "People Analyst",
    dept: "Personas",
    country: "Argentina",
    office: "Buenos Aires",
    status: "Activo",
    joined: "2022-06-28",
    birthday: "1993-11-14",
    modality: "Híbrido",
    lead: "Florencia Méndez",
    email: "camila.torres@huma.com",
    gender: "Mujer",
  },
  {
    id: "E-1051",
    name: "Felipe González",
    role: "Especialista de Marca",
    dept: "Marketing",
    country: "Chile",
    office: "Santiago",
    status: "Activo",
    joined: "2024-03-11",
    birthday: "1988-09-30",
    modality: "Remoto",
    lead: "Priya Shah",
    email: "felipe.gonzalez@huma.com",
    gender: "Hombre",
  },
];

export const exits: Exit[] = [
  {
    id: "X-901",
    name: "Gustavo Índigo",
    dept: "Comercial",
    joined: "2021-03-15",
    exitDate: "2025-06-22",
    tenure: "4 años 3 meses",
    reason: "Renuncia voluntaria",
  },
  {
    id: "X-902",
    name: "Marina Silva",
    dept: "Soporte",
    joined: "2022-09-01",
    exitDate: "2025-05-10",
    tenure: "2 años 8 meses",
    reason: "Mejor oferta externa",
  },
  {
    id: "X-903",
    name: "Julián Ríos",
    dept: "Ventas",
    joined: "2023-01-20",
    exitDate: "2025-04-30",
    tenure: "2 años 3 meses",
    reason: "Fin de proyecto",
  },
  {
    id: "X-904",
    name: "Elena Vargas",
    dept: "Marketing",
    joined: "2020-07-12",
    exitDate: "2025-03-15",
    tenure: "4 años 8 meses",
    reason: "Motivos personales",
  },
  {
    id: "X-905",
    name: "Tomás Herrera",
    dept: "Ingeniería",
    joined: "2021-11-08",
    exitDate: "2025-02-28",
    tenure: "3 años 3 meses",
    reason: "Cambio de rubro",
  },
];

export type OnbCandidate = {
  id: string;
  name: string;
  role: string;
  area: string;
  startDate: string;
  stage: string;
};

// Candidates in progress = offer accepted + contract signed, have NOT yet started
// their onboarding. They are exactly the same people as "Próximos ingresos" in Payroll.
function daysFromToday(n: number) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString("sv-SE");
}

export const onboardingCandidates: OnbCandidate[] = [
  {
    id: "C-01",
    name: "Martina López",
    role: "Diseñadora Sr",
    area: "Diseño",
    startDate: daysFromToday(3),
    stage: "Contrato firmado",
  },
  {
    id: "C-02",
    name: "Andrés Ruiz",
    role: "Ingeniero QA",
    area: "Ingeniería",
    startDate: daysFromToday(6),
    stage: "Contrato firmado",
  },
  {
    id: "C-03",
    name: "Valeria Núñez",
    role: "Content Strategist",
    area: "Marketing",
    startDate: daysFromToday(12),
    stage: "Contrato firmado",
  },
  {
    id: "C-04",
    name: "Diego Fuentes",
    role: "Data Engineer",
    area: "Analítica",
    startDate: daysFromToday(21),
    stage: "Contrato firmado",
  },
];

/** Upcoming hires in Payroll — derived from the candidates, to avoid duplicating people. */
export type UpcomingHire = {
  id: string;
  name: string;
  role: string;
  dept: string;
  country: string;
  office: string;
  modality: "Presencial" | "Híbrido" | "Remoto";
  joined: string;
  birthday: string;
  lead: string;
  email: string;
  status: "Activo";
  startDate: string;
};

const upcomingExtras: Record<
  string,
  Pick<UpcomingHire, "country" | "office" | "modality" | "birthday" | "lead" | "email">
> = {
  "C-01": {
    country: "Argentina",
    office: "Buenos Aires",
    modality: "Híbrido",
    birthday: "1993-04-12",
    lead: "Sofía Almeida",
    email: "martina.lopez@huma.app",
  },
  "C-02": {
    country: "Argentina",
    office: "Buenos Aires",
    modality: "Presencial",
    birthday: "1990-02-20",
    lead: "Noah Becker",
    email: "andres.ruiz@huma.app",
  },
  "C-03": {
    country: "Uruguay",
    office: "Remoto",
    modality: "Remoto",
    birthday: "1995-11-02",
    lead: "Florencia Méndez",
    email: "valeria.nunez@huma.app",
  },
  "C-04": {
    country: "Chile",
    office: "Remoto",
    modality: "Remoto",
    birthday: "1992-07-30",
    lead: "Florencia Méndez",
    email: "diego.fuentes@huma.app",
  },
};

export const upcomingHires: UpcomingHire[] = onboardingCandidates.map((c) => ({
  id: c.id,
  name: c.name,
  role: c.role,
  dept: c.area,
  joined: c.startDate,
  startDate: c.startDate,
  status: "Activo" as const,
  ...upcomingExtras[c.id],
}));

// ---------- Records ----------
export type PersonnelRecord = {
  fileNumber: string;
  name: string;
  area: string;
  country: string;
  role: string;
  hasPdf: boolean;
};

export const personnelRecords: PersonnelRecord[] = [
  {
    fileNumber: "LG-0001",
    name: "Ana Martínez",
    area: "Diseño",
    country: "España",
    role: "Diseñadora de Producto",
    hasPdf: true,
  },
  {
    fileNumber: "LG-0002",
    name: "Lucas Pereira",
    area: "Ingeniería",
    country: "Argentina",
    role: "Ingeniero Backend",
    hasPdf: true,
  },
  {
    fileNumber: "LG-0003",
    name: "Sofía Almeida",
    area: "Personas",
    country: "Portugal",
    role: "HR Partner",
    hasPdf: false,
  },
  {
    fileNumber: "LG-0004",
    name: "Liam Carter",
    area: "Ventas",
    country: "EE.UU.",
    role: "Ejecutivo de Ventas",
    hasPdf: true,
  },
  {
    fileNumber: "LG-0005",
    name: "Yuki Tanaka",
    area: "Analítica",
    country: "Japón",
    role: "Analista de Datos",
    hasPdf: true,
  },
  {
    fileNumber: "LG-0006",
    name: "Mateo Rivera",
    area: "Soporte",
    country: "México",
    role: "Líder de Soporte",
    hasPdf: true,
  },
  {
    fileNumber: "LG-0007",
    name: "Priya Shah",
    area: "Marketing",
    country: "Reino Unido",
    role: "Gerente de Marketing",
    hasPdf: false,
  },
  {
    fileNumber: "LG-0008",
    name: "Noah Becker",
    area: "Ingeniería",
    country: "Alemania",
    role: "Ingeniero DevOps",
    hasPdf: false,
  },
  {
    fileNumber: "LG-0009",
    name: "Camila Torres",
    area: "Personas",
    country: "Argentina",
    role: "People Analyst",
    hasPdf: true,
  },
  {
    fileNumber: "LG-0010",
    name: "Felipe González",
    area: "Marketing",
    country: "Chile",
    role: "Especialista de Marca",
    hasPdf: true,
  },
];

// Personal emails helper (extension without breaking Employee type)
export const personalEmails: Record<string, string> = {
  "E-1042": "ana.mtz@gmail.com",
  "E-1043": "lucaspereira@outlook.com",
  "E-1044": "sofia.almeida@gmail.com",
  "E-1045": "liamcarter@icloud.com",
  "E-1046": "yuki.tanaka@gmail.com",
  "E-1047": "mateor@gmail.com",
  "E-1048": "priya.shah@outlook.com",
  "E-1049": "noah.becker@gmail.com",
  "E-1050": "camitorres@gmail.com",
  "E-1051": "felipeg@gmail.com",
};

// Extended exit info
export const exitExtras: Record<
  string,
  { position: string; personalEmail: string; email: string }
> = {
  "X-901": {
    position: "Ejecutivo Comercial Sr",
    personalEmail: "gustavo.indigo@gmail.com",
    email: "gustavo.indigo@huma.com",
  },
  "X-902": {
    position: "Analista de Soporte",
    personalEmail: "marina.silva@outlook.com",
    email: "marina.silva@huma.com",
  },
  "X-903": {
    position: "Ejecutivo de Ventas",
    personalEmail: "julian.rios@gmail.com",
    email: "julian.rios@huma.com",
  },
  "X-904": {
    position: "Content Manager",
    personalEmail: "elena.vargas@outlook.com",
    email: "elena.vargas@huma.com",
  },
  "X-905": {
    position: "Ingeniero de Software",
    personalEmail: "tomas.herrera@gmail.com",
    email: "tomas.herrera@huma.com",
  },
};
