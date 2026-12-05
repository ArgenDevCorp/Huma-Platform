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

export type Exit = {
  id: string;
  name: string;
  dept: string;
  joined: string;
  exitDate: string;
  tenure: string;
  reason: string;
};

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
  /** B13: the step is a task of the onboarding buddy (validated by save_employee_checklist). */
  assignee?: "buddy" | null;
};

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

// ---------- Pending tasks (today / tomorrow / next 7 days) ----------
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
