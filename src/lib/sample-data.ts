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

export type OnbStep = {
  id: number;
  title: string;
  done: boolean;
  owner: string;
  due: string;
  automation?: string;
  area?: string;
  person?: string;
  /**
   * Employee responsible for the step (picked from the list). Their portal shows it under
   * "Mis pendientes" and they may complete it (portal_complete_onboarding_task). Steps with only
   * a free-text `person` (older checklists) have no portal owner until someone picks them again.
   */
  personId?: string;
  /** B13: the step is a task of the onboarding buddy (validated by save_employee_checklist). */
  assignee?: "buddy" | null;
};

// ---------- Offboarding phases (mirror onboarding) ----------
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
