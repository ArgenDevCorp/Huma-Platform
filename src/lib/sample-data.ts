export const kpis = {
  totalHires: 142,
  totalExits: 38,
  turnoverRate: 8.4,
  topTurnoverDept: "Ventas",
  satisfaction: 4.3,
  newHiresThisMonth: 17,
};

export const hiringTrend = [
  { month: "Ene", hires: 8, exits: 3 },
  { month: "Feb", hires: 12, exits: 4 },
  { month: "Mar", hires: 15, exits: 5 },
  { month: "Abr", hires: 10, exits: 6 },
  { month: "May", hires: 18, exits: 4 },
  { month: "Jun", hires: 14, exits: 3 },
  { month: "Jul", hires: 20, exits: 5 },
  { month: "Ago", hires: 17, exits: 4 },
  { month: "Sep", hires: 13, exits: 2 },
  { month: "Oct", hires: 15, exits: 1 },
  { month: "Nov", hires: 12, exits: 0 },
  { month: "Dic", hires: 8, exits: 1 },
];

export const satisfactionTrend = [
  { quarter: "T1 '24", score: 3.9 },
  { quarter: "T2 '24", score: 4.0 },
  { quarter: "T3 '24", score: 4.1 },
  { quarter: "T4 '24", score: 4.2 },
  { quarter: "T1 '25", score: 4.3 },
  { quarter: "T2 '25", score: 4.3 },
];

export const departmentTurnover = [
  { name: "Ventas", value: 14.2 },
  { name: "Soporte", value: 11.5 },
  { name: "Ingeniería", value: 6.1 },
  { name: "Marketing", value: 8.8 },
  { name: "Diseño", value: 5.2 },
  { name: "Operaciones", value: 7.4 },
];

export const retentionData = [
  { month: "M1", retention: 100 },
  { month: "M3", retention: 96 },
  { month: "M6", retention: 92 },
  { month: "M12", retention: 87 },
  { month: "M18", retention: 81 },
  { month: "M24", retention: 76 },
];

export type Employee = {
  id: string;
  name: string;
  role: string;
  dept: string;
  country: string;
  office: string;
  status: "Activo" | "Onboarding" | "Baja";
  joined: string;
  birthday: string;
  modality: "Presencial" | "Híbrido" | "Remoto";
  lead: string;
  email: string;
  gender?: "Mujer" | "Hombre" | "No binario";
};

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

export type Exit = {
  id: string;
  name: string;
  dept: string;
  joined: string;
  exitDate: string;
  tenure: string;
  reason: string;
};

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

// Candidatos en proceso = propuesta aceptada + contrato firmado, todavía NO iniciaron
// su onboarding. Son exactamente las mismas personas que "Próximos ingresos" en Nómina.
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

/** Próximos ingresos en Nómina — derivado de los candidatos, para no duplicar personas. */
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

export type OnbPhase = {
  id: string;
  title: string;
  subtitle: string;
  steps: OnbStep[];
};

export const onboardingPhases: OnbPhase[] = [
  {
    id: "pre",
    title: "Fase 1 · Pre-boarding",
    subtitle: "Antes del primer día",
    steps: [
      {
        id: 101,
        title: "Registrar ingreso y solicitar documentación",
        done: true,
        owner: "RRHH",
        due: "12 may",
        automation: "Recordatorio automático",
      },
      {
        id: 102,
        title: "Preparar equipo de trabajo",
        done: true,
        owner: "IT / Operaciones",
        due: "13 may",
      },
      {
        id: 103,
        title: "Crear cuentas y accesos",
        done: false,
        owner: "IT / RRHH",
        due: "14 may",
        automation: "Workflow accesos",
      },
      {
        id: 104,
        title: "Asignar Buddy / Referente",
        done: false,
        owner: "Líder de área",
        due: "14 may",
      },
    ],
  },
  {
    id: "day1",
    title: "Fase 2 · Día 1",
    subtitle: "Bienvenida y presentación",
    steps: [
      {
        id: 201,
        title: "Enviar mail de bienvenida",
        done: false,
        owner: "RRHH / People Ops",
        due: "15 may",
        automation: "Mail automático",
      },
      {
        id: 202,
        title: "Entregar kit de bienvenida",
        done: false,
        owner: "People Ops",
        due: "15 may",
      },
      {
        id: 203,
        title: "Reunión de presentación inicial",
        done: false,
        owner: "Líder de área",
        due: "15 may",
      },
    ],
  },
  {
    id: "week1",
    title: "Fase 3 · Primera semana",
    subtitle: "Integración con el equipo",
    steps: [
      {
        id: 301,
        title: "Coordinar reuniones con Stakeholders",
        done: false,
        owner: "Líder de área",
        due: "19 may",
      },
      {
        id: 302,
        title: "Check-in de primera semana",
        done: false,
        owner: "RRHH / People Ops",
        due: "22 may",
        automation: "Encuesta",
      },
    ],
  },
  {
    id: "follow",
    title: "Fase 4 · Seguimiento",
    subtitle: "Evaluación y feedback",
    steps: [
      {
        id: 401,
        title: "Reunión de feedback del primer mes",
        done: false,
        owner: "RRHH / People Ops",
        due: "12 jun",
      },
      {
        id: 402,
        title: "Encuesta de Onboarding",
        done: false,
        owner: "RRHH / People Ops",
        due: "12 jul",
        automation: "Encuesta 60 días",
      },
    ],
  },
];

export const departments = [
  { name: "Ingeniería", lead: "Lucas Pereira", headcount: 48 },
  { name: "Ventas", lead: "Liam Carter", headcount: 32 },
  { name: "Diseño", lead: "Ana Martínez", headcount: 12 },
  { name: "Marketing", lead: "Priya Shah", headcount: 14 },
  { name: "Soporte", lead: "Mateo Rivera", headcount: 22 },
  { name: "Personas", lead: "Sofía Almeida", headcount: 8 },
];

export const onboardingTasks = [
  { id: 1, title: "Firmar carta de oferta", done: true },
  { id: 2, title: "Subir DNI y documentos fiscales", done: true },
  { id: 3, title: "Completar perfil personal", done: true },
  { id: 4, title: "Ver video introductorio de la empresa", done: false },
  { id: 5, title: "Conocer a tu buddy asignado", done: false },
  { id: 6, title: "Configurar workstation y herramientas", done: false },
  { id: 7, title: "Encuesta de primera semana", done: false },
];

export const automations = [
  {
    id: 1,
    title: "Enviar mail de bienvenida",
    who: "Sofía Almeida",
    when: "Hoy, 09:00",
    status: "Pendiente",
    type: "email",
  },
  {
    id: 2,
    title: "Enviar encuesta de 30 días",
    who: "Noah Becker",
    when: "Mañana, 10:00",
    status: "Programada",
    type: "survey",
  },
  {
    id: 3,
    title: "Recordatorio: 1:1 con buddy",
    who: "Sofía Almeida",
    when: "Jueves, 15:00",
    status: "Programada",
    type: "reminder",
  },
  {
    id: 4,
    title: "Felicitar cumpleaños",
    who: "Lucas Pereira",
    when: "12 jun, 09:00",
    status: "Programada",
    type: "birthday",
  },
  {
    id: 5,
    title: "Encuesta de clima trimestral",
    who: "Toda la empresa",
    when: "1 jul, 09:00",
    status: "Programada",
    type: "survey",
  },
];

export const surveys = [
  {
    id: "S-01",
    name: "Pulse de Compromiso T2",
    type: "Pulse",
    responses: 184,
    total: 210,
    status: "Activa",
  },
  {
    id: "S-02",
    name: "Nuevos ingresos · 30 días",
    type: "Onboarding",
    responses: 12,
    total: 17,
    status: "Activa",
  },
  {
    id: "S-03",
    name: "Encuesta anual de clima",
    type: "Trimestral",
    responses: 198,
    total: 210,
    status: "Cerrada",
  },
  {
    id: "S-04",
    name: "Feedback a managers",
    type: "Anónima",
    responses: 64,
    total: 120,
    status: "Activa",
  },
];

export const surveyInsights = [
  {
    type: "positive",
    text: "El 70% de los empleados se siente satisfecho con su rol.",
    metric: "70%",
  },
  {
    type: "warning",
    text: "El área de Ventas presenta el mayor nivel de estrés reportado.",
    metric: "Ventas",
  },
  {
    type: "positive",
    text: "Los nuevos ingresos valoran muy positivamente el onboarding.",
    metric: "4.6/5",
  },
  {
    type: "neutral",
    text: "La satisfacción con el liderazgo se mantiene estable este trimestre.",
    metric: "4.2/5",
  },
  { type: "warning", text: "Crece la demanda de flexibilidad horaria en Soporte.", metric: "+18%" },
];

export const surveyThermometers = [
  { label: "Compromiso", value: 78 },
  { label: "Bienestar", value: 71 },
  { label: "Liderazgo", value: 82 },
  { label: "Cultura", value: 86 },
  { label: "Crecimiento", value: 64 },
];

export const heatmap = [
  { dept: "Ingeniería", scores: [4.4, 4.2, 4.5, 4.1, 4.3] },
  { dept: "Ventas", scores: [3.6, 3.8, 3.9, 3.5, 3.7] },
  { dept: "Diseño", scores: [4.6, 4.5, 4.7, 4.4, 4.6] },
  { dept: "Soporte", scores: [3.9, 4.0, 3.8, 4.1, 4.0] },
  { dept: "Marketing", scores: [4.2, 4.3, 4.0, 4.1, 4.2] },
  { dept: "Personas", scores: [4.7, 4.6, 4.8, 4.5, 4.7] },
];
export const heatmapDims = ["Compromiso", "Bienestar", "Crecimiento", "Liderazgo", "Cultura"];

export const calendarEvents = [
  { date: "2025-06-04", type: "birthday", title: "Cumple de Ana Martínez" },
  { date: "2025-06-12", type: "birthday", title: "Cumple de Lucas Pereira" },
  { date: "2025-06-18", type: "birthday", title: "Cumple de Mateo Rivera" },
  { date: "2025-06-22", type: "birthday", title: "Cumple de Noah Becker" },
  { date: "2025-06-28", type: "birthday", title: "Cumple de Liam Carter" },
  { date: "2025-06-05", type: "onboarding", title: "Bienvenida: Sofía Almeida" },
  { date: "2025-06-15", type: "onboarding", title: "Check-in 30d: Noah Becker" },
  { date: "2025-06-20", type: "survey", title: "Encuesta de clima" },
];

// ---------- Onboarding module ----------
export type OnbStep = {
  id: number;
  title: string;
  done: boolean;
  owner: string;
  due: string;
  automation?: string;
  area?: string;
  person?: string;
};

export const onboardingSteps: OnbStep[] = [
  { id: 1, title: "Registrar ingreso", done: true, owner: "RRHH", due: "12 may" },
  {
    id: 2,
    title: "Enviar mail de bienvenida",
    done: true,
    owner: "RRHH",
    due: "12 may",
    automation: "Mail automático",
  },
  { id: 3, title: "Asignar buddy o referente", done: true, owner: "Líder de área", due: "13 may" },
  { id: 4, title: "Enviar kit de bienvenida", done: false, owner: "People Ops", due: "14 may" },
  {
    id: 5,
    title: "Solicitar documentación",
    done: false,
    owner: "RRHH",
    due: "15 may",
    automation: "Recordatorio",
  },
  { id: 6, title: "Firmar contrato", done: false, owner: "Legales", due: "16 may" },
  { id: 7, title: "Crear accesos y herramientas", done: false, owner: "IT", due: "17 may" },
  {
    id: 8,
    title: "Agendar reunión de presentación",
    done: false,
    owner: "Líder de área",
    due: "19 may",
  },
  {
    id: 9,
    title: "Enviar encuesta de primera semana",
    done: false,
    owner: "RRHH",
    due: "22 may",
    automation: "Encuesta",
  },
  {
    id: 10,
    title: "Enviar encuesta de primer mes",
    done: false,
    owner: "RRHH",
    due: "12 jun",
    automation: "Encuesta",
  },
];

export const offboardingSteps: OnbStep[] = [
  { id: 1, title: "Registrar fecha y motivo de baja", done: true, owner: "RRHH", due: "22 jun" },
  {
    id: 2,
    title: "Informar al líder y áreas involucradas",
    done: true,
    owner: "RRHH",
    due: "22 jun",
  },
  {
    id: 3,
    title: "Enviar comunicación de baja",
    done: false,
    owner: "Comunicación interna",
    due: "23 jun",
  },
  {
    id: 4,
    title: "Enviar encuesta de salida",
    done: false,
    owner: "RRHH",
    due: "25 jun",
    automation: "Encuesta",
  },
  { id: 5, title: "Coordinar devolución de equipos", done: false, owner: "IT", due: "27 jun" },
  {
    id: 6,
    title: "Revocar accesos",
    done: false,
    owner: "IT",
    due: "30 jun",
    automation: "Workflow accesos",
  },
  { id: 7, title: "Envío de Documentación Relevante", done: false, owner: "RRHH", due: "30 jun" },
  { id: 8, title: "Realizar entrevista de salida", done: false, owner: "RRHH", due: "1 jul" },
  { id: 9, title: "Cerrar proceso de offboarding", done: false, owner: "RRHH", due: "2 jul" },
];

export const payrollActions = [
  {
    id: 1,
    title: "Enviar saludos de cumpleaños",
    detail: "5 personas este mes",
    icon: "cake",
    action: "Programar",
  },
  {
    id: 2,
    title: "Enviar saludos por aniversario",
    detail: "3 personas próximas",
    icon: "sparkles",
    action: "Programar",
  },
  {
    id: 3,
    title: "Enviar encuesta de clima",
    detail: "Próxima ventana: julio",
    icon: "clipboard",
    action: "Configurar",
  },
  {
    id: 4,
    title: "Programar encuesta trimestral",
    detail: "Vencimiento: 1 jul",
    icon: "calendar",
    action: "Programar",
  },
  {
    id: 5,
    title: "Revisar personas próximas a cumplir primer mes",
    detail: "2 personas",
    icon: "sprout",
    action: "Ver",
  },
  {
    id: 6,
    title: "Revisar personas con aniversario laboral",
    detail: "Junio: 4 aniversarios",
    icon: "award",
    action: "Ver",
  },
  {
    id: 7,
    title: "Programar comunicaciones internas",
    detail: "All-hands del 30 jun",
    icon: "megaphone",
    action: "Programar",
  },
  {
    id: 8,
    title: "Recordar documentación pendiente",
    detail: "3 personas con docs incompletos",
    icon: "file",
    action: "Recordar",
  },
];

export type PendingAction = {
  id: number;
  bucket: "today" | "week" | "scheduled";
  type: string;
  person: string;
  when: string;
  owner: string;
  status: "Pendiente" | "Programada" | "En curso";
};

export const pendingActions: PendingAction[] = [
  {
    id: 1,
    bucket: "today",
    type: "Enviar mail de bienvenida",
    person: "Sofía Almeida",
    when: "Hoy, 09:00",
    owner: "RRHH",
    status: "Pendiente",
  },
  {
    id: 2,
    bucket: "today",
    type: "1:1 con buddy",
    person: "Sofía Almeida",
    when: "Hoy, 15:00",
    owner: "Lucas Pereira",
    status: "Programada",
  },
  {
    id: 3,
    bucket: "today",
    type: "Devolución de equipo",
    person: "Gustavo Índigo",
    when: "Hoy, 17:00",
    owner: "IT",
    status: "Pendiente",
  },
  {
    id: 4,
    bucket: "week",
    type: "Encuesta de primer mes",
    person: "Noah Becker",
    when: "Mañana, 10:00",
    owner: "People Ops",
    status: "Programada",
  },
  {
    id: 5,
    bucket: "week",
    type: "Recordatorio docs",
    person: "Camila Torres",
    when: "Jueves, 09:00",
    owner: "RRHH",
    status: "Programada",
  },
  {
    id: 6,
    bucket: "week",
    type: "Entrevista de salida",
    person: "Gustavo Índigo",
    when: "Viernes, 11:00",
    owner: "RRHH",
    status: "Programada",
  },
  {
    id: 7,
    bucket: "scheduled",
    type: "Encuesta de clima trimestral",
    person: "Toda la empresa",
    when: "1 jul, 09:00",
    owner: "RRHH",
    status: "Programada",
  },
  {
    id: 8,
    bucket: "scheduled",
    type: "Felicitación de cumpleaños",
    person: "Liam Carter",
    when: "28 jun, 09:00",
    owner: "Automatización",
    status: "Programada",
  },
  {
    id: 9,
    bucket: "scheduled",
    type: "Aniversario · 3 años",
    person: "Camila Torres",
    when: "28 jun, 09:00",
    owner: "Automatización",
    status: "Programada",
  },
];

export const newHiresInProgress = [
  {
    id: "E-1044",
    name: "Sofía Almeida",
    role: "HR Partner",
    area: "Personas",
    joined: "12 de mayo",
    progress: 43,
    stepsDone: 3,
    stepsTotal: 7,
    nextAction: "Enviar encuesta de primera semana",
    owner: "Florencia Méndez",
    initials: "SA",
  },
  {
    id: "E-1049",
    name: "Noah Becker",
    role: "Ingeniero DevOps",
    area: "Ingeniería",
    joined: "15 de mayo",
    progress: 18,
    stepsDone: 1,
    stepsTotal: 7,
    nextAction: "Solicitar documentación",
    owner: "Florencia Méndez",
    initials: "NB",
  },
  {
    id: "E-1051",
    name: "Camila Torres",
    role: "People Analyst",
    area: "RRHH",
    joined: "1 de junio",
    progress: 70,
    stepsDone: 5,
    stepsTotal: 7,
    nextAction: "Agendar reunión de presentación",
    owner: "Florencia Méndez",
    initials: "CT",
  },
  {
    id: "E-1055",
    name: "Mateo Rivera",
    role: "Product Designer",
    area: "Diseño",
    joined: "3 de junio",
    progress: 55,
    stepsDone: 4,
    stepsTotal: 7,
    nextAction: "Cargar documentación en el legajo",
    owner: "Florencia Méndez",
    initials: "MR",
  },
  {
    id: "E-1058",
    name: "Felipe González",
    role: "Marketing Analyst",
    area: "Marketing",
    joined: "10 de junio",
    progress: 25,
    stepsDone: 2,
    stepsTotal: 7,
    nextAction: "Enviar bienvenida y accesos",
    owner: "Florencia Méndez",
    initials: "FG",
  },
  {
    id: "E-1061",
    name: "Valentina Ruiz",
    role: "QA Engineer",
    area: "Ingeniería",
    joined: "18 de junio",
    progress: 10,
    stepsDone: 1,
    stepsTotal: 7,
    nextAction: "Coordinar day-one con líder",
    owner: "Florencia Méndez",
    initials: "VR",
  },
];

// Hitos: próximos eventos operativos (ingresos, bajas, aniversarios)
export const upcomingMilestones = [
  {
    id: "m1",
    day: 15,
    month: "JUN",
    type: "ingreso",
    title: "Ingresa Felipe González",
    area: "Marketing",
  },
  {
    id: "m2",
    day: 22,
    month: "JUN",
    type: "baja",
    title: "Último día de Gustavo Índigo",
    area: "Comercial",
  },
  {
    id: "m3",
    day: 28,
    month: "JUN",
    type: "aniversario",
    title: "Aniversario de Camila Torres",
    area: "RRHH",
  },
  {
    id: "m4",
    day: 1,
    month: "JUL",
    type: "ingreso",
    title: "Ingresa Martina López",
    area: "Diseño",
  },
];

// ---------- Summary KPIs comparisons (Resumen) ----------
export const summaryKpis = {
  hires: { value: 142, delta: "+12%", positive: true, vs: "vs. mismo período 2024" },
  exits: { value: 38, delta: "-8%", positive: true, vs: "vs. mismo período 2024" },
  turnover: { value: "8.4%", delta: "-1.2 pp", positive: true, vs: "vs. mismo período 2024" },
  onboarding: { value: 6 },
  currentPayroll: { value: 286 },
  historicalPayroll: { value: 324 },
};

// ---------- Colaboradores en offboarding ----------
export const offboardingInProgress = [
  {
    id: "X-901",
    name: "Gustavo Índigo",
    role: "Ejecutivo Comercial",
    area: "Comercial",
    lastDay: "22 de junio",
    progress: 55,
    stepsDone: 4,
    stepsTotal: 7,
    nextAction: "Coordinar entrevista de salida",
    owner: "Florencia Méndez",
    initials: "GI",
  },
  {
    id: "X-902",
    name: "Marina Silva",
    role: "Analista de Soporte",
    area: "Soporte",
    lastDay: "30 de junio",
    progress: 30,
    stepsDone: 2,
    stepsTotal: 7,
    nextAction: "Gestionar devolución de equipos",
    owner: "Mateo Rivera",
    initials: "MS",
  },
];

// ---------- Offboarding phases (mirror onboarding) ----------
export const offboardingPhases: OnbPhase[] = [
  {
    id: "off-inicio",
    title: "Fase 1 · Inicio del proceso",
    subtitle: "Registro y planificación",
    steps: [
      {
        id: 501,
        title: "Registrar fecha y motivo de baja",
        done: true,
        owner: "RRHH",
        due: "22 jun",
      },
      { id: 502, title: "Definir plan de transición", done: true, owner: "Líder", due: "23 jun" },
    ],
  },
  {
    id: "off-cierre",
    title: "Fase 2 · Cierre operativo",
    subtitle: "Cierre administrativo y técnico",
    steps: [
      {
        id: 511,
        title: "Gestionar devolución de equipos",
        done: false,
        owner: "IT",
        due: "27 jun",
      },
      {
        id: 512,
        title: "Revocar accesos",
        done: false,
        owner: "IT",
        due: "30 jun",
        automation: "Workflow accesos",
      },
      {
        id: 513,
        title: "Envío de Documentación Relevante",
        done: false,
        owner: "RRHH",
        due: "30 jun",
      },
    ],
  },
  {
    id: "off-salida",
    title: "Fase 3 · Salida",
    subtitle: "Cierre humano y feedback",
    steps: [
      { id: 521, title: "Realizar entrevista de salida", done: false, owner: "RRHH", due: "1 jul" },
      {
        id: 522,
        title: "Enviar encuesta de salida",
        done: false,
        owner: "RRHH",
        due: "2 jul",
        automation: "Encuesta",
      },
      { id: 523, title: "Cerrar proceso de offboarding", done: false, owner: "RRHH", due: "3 jul" },
    ],
  },
];

// ---------- Tareas pendientes (hoy / mañana / próximos 7 días) ----------
export type TaskBucket = "today" | "tomorrow" | "week";

export type Next7Task = {
  id: number;
  title: string;
  person: string;
  when: string;
  owner: string;
  bucket: TaskBucket;
  status: "Pendiente" | "Programada" | "En curso";
};

export const onboardingNext7Days: Next7Task[] = [
  {
    id: 1,
    title: "Enviar mail de bienvenida",
    person: "Sofía Almeida",
    when: "Hoy, 09:00",
    owner: "RRHH",
    bucket: "today",
    status: "Pendiente",
  },
  {
    id: 5,
    title: "Preparar accesos y equipo",
    person: "Valentina Ruiz",
    when: "Hoy, 12:00",
    owner: "IT",
    bucket: "today",
    status: "Pendiente",
  },
  {
    id: 2,
    title: "Coordinar reunión con stakeholders",
    person: "Noah Becker",
    when: "Mañana, 11:00",
    owner: "Líder de área",
    bucket: "tomorrow",
    status: "Programada",
  },
  {
    id: 6,
    title: "Asignar buddy y agenda de día 1",
    person: "Felipe González",
    when: "Mañana, 16:00",
    owner: "People Ops",
    bucket: "tomorrow",
    status: "Programada",
  },
  {
    id: 3,
    title: "Check-in de primera semana",
    person: "Camila Torres",
    when: "Jueves, 15:00",
    owner: "People Ops",
    bucket: "week",
    status: "Programada",
  },
  {
    id: 4,
    title: "Enviar encuesta del primer mes",
    person: "Noah Becker",
    when: "Viernes, 10:00",
    owner: "People Ops",
    bucket: "week",
    status: "Programada",
  },
];

export const offboardingNext7Days: Next7Task[] = [
  {
    id: 1,
    title: "Gestionar devolución de equipos",
    person: "Gustavo Índigo",
    when: "Hoy, 17:00",
    owner: "IT",
    bucket: "today",
    status: "Pendiente",
  },
  {
    id: 5,
    title: "Cierre de cuentas y licencias",
    person: "Gustavo Índigo",
    when: "Hoy, 18:00",
    owner: "IT",
    bucket: "today",
    status: "Pendiente",
  },
  {
    id: 3,
    title: "Revocar accesos",
    person: "Marina Silva",
    when: "Mañana, 09:00",
    owner: "IT",
    bucket: "tomorrow",
    status: "Programada",
  },
  {
    id: 2,
    title: "Entrevista de salida",
    person: "Gustavo Índigo",
    when: "Viernes, 11:00",
    owner: "RRHH",
    bucket: "week",
    status: "Programada",
  },
  {
    id: 4,
    title: "Enviar encuesta de salida",
    person: "Marina Silva",
    when: "Martes, 10:00",
    owner: "RRHH",
    bucket: "week",
    status: "Programada",
  },
];

// ---------- Legajos ----------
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
