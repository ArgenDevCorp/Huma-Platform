/**
 * Built-in onboarding and offboarding checklists (PL-07), in each organization language. A
 * company without its own template uses these. No i18n import: the cron (B20 checklist
 * materialization) loads this module outside Vite, and the texts are stored with each
 * person's checklist, so they follow the organization's language, not the viewer's.
 * Step ids are stable (101…, 501…): saved checklists and older links refer to them.
 */
import type { ChecklistKind, ChecklistTemplate, TemplateLocale } from "./model";

const onboardingEs: ChecklistTemplate = {
  phases: [
    {
      id: "pre",
      title: "Fase 1 · Pre-boarding",
      subtitle: "Antes del primer día",
      steps: [
        {
          id: 101,
          title: "Registrar ingreso y solicitar documentación",
          owner: "RRHH",
          offsetDays: -3,
          automation: "Recordatorio automático",
        },
        {
          id: 102,
          title: "Preparar equipo de trabajo",
          owner: "IT / Operaciones",
          offsetDays: -2,
        },
        {
          id: 103,
          title: "Crear cuentas y accesos",
          owner: "IT / RRHH",
          offsetDays: -1,
          automation: "Workflow accesos",
        },
        { id: 104, title: "Asignar Buddy / Referente", owner: "Líder de área", offsetDays: -1 },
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
          owner: "RRHH / People Ops",
          offsetDays: 0,
          automation: "Mail automático",
        },
        { id: 202, title: "Entregar kit de bienvenida", owner: "People Ops", offsetDays: 0 },
        {
          id: 203,
          title: "Reunión de presentación inicial",
          owner: "Líder de área",
          offsetDays: 0,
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
          owner: "Líder de área",
          offsetDays: 4,
        },
        {
          id: 302,
          title: "Check-in de primera semana",
          owner: "RRHH / People Ops",
          offsetDays: 7,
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
          owner: "RRHH / People Ops",
          offsetDays: 30,
        },
        {
          id: 402,
          title: "Encuesta de Onboarding",
          owner: "RRHH / People Ops",
          offsetDays: 60,
          automation: "Encuesta 60 días",
        },
      ],
    },
  ],
};

const onboardingEn: ChecklistTemplate = {
  phases: [
    {
      id: "pre",
      title: "Phase 1 · Pre-boarding",
      subtitle: "Before the first day",
      steps: [
        {
          id: 101,
          title: "Register the hire and request documents",
          owner: "HR",
          offsetDays: -3,
          automation: "Automatic reminder",
        },
        { id: 102, title: "Prepare work equipment", owner: "IT / Operations", offsetDays: -2 },
        {
          id: 103,
          title: "Create accounts and access",
          owner: "IT / HR",
          offsetDays: -1,
          automation: "Access workflow",
        },
        { id: 104, title: "Assign a buddy / mentor", owner: "Team lead", offsetDays: -1 },
      ],
    },
    {
      id: "day1",
      title: "Phase 2 · Day 1",
      subtitle: "Welcome and introductions",
      steps: [
        {
          id: 201,
          title: "Send the welcome email",
          owner: "HR / People Ops",
          offsetDays: 0,
          automation: "Automatic email",
        },
        { id: 202, title: "Hand over the welcome kit", owner: "People Ops", offsetDays: 0 },
        { id: 203, title: "Initial introduction meeting", owner: "Team lead", offsetDays: 0 },
      ],
    },
    {
      id: "week1",
      title: "Phase 3 · First week",
      subtitle: "Getting to know the team",
      steps: [
        {
          id: 301,
          title: "Schedule meetings with stakeholders",
          owner: "Team lead",
          offsetDays: 4,
        },
        {
          id: 302,
          title: "First-week check-in",
          owner: "HR / People Ops",
          offsetDays: 7,
          automation: "Survey",
        },
      ],
    },
    {
      id: "follow",
      title: "Phase 4 · Follow-up",
      subtitle: "Review and feedback",
      steps: [
        {
          id: 401,
          title: "First-month feedback meeting",
          owner: "HR / People Ops",
          offsetDays: 30,
        },
        {
          id: 402,
          title: "Onboarding survey",
          owner: "HR / People Ops",
          offsetDays: 60,
          automation: "60-day survey",
        },
      ],
    },
  ],
};

const offboardingEs: ChecklistTemplate = {
  phases: [
    {
      id: "off-inicio",
      title: "Fase 1 · Inicio del proceso",
      subtitle: "Registro y planificación",
      steps: [
        { id: 501, title: "Registrar fecha y motivo de baja", owner: "RRHH", offsetDays: -14 },
        { id: 502, title: "Definir plan de transición", owner: "Líder", offsetDays: -13 },
      ],
    },
    {
      id: "off-cierre",
      title: "Fase 2 · Cierre operativo",
      subtitle: "Cierre administrativo y técnico",
      steps: [
        { id: 511, title: "Gestionar devolución de equipos", owner: "IT", offsetDays: -2 },
        {
          id: 512,
          title: "Revocar accesos",
          owner: "IT",
          offsetDays: 0,
          automation: "Workflow accesos",
        },
        { id: 513, title: "Envío de Documentación Relevante", owner: "RRHH", offsetDays: 0 },
      ],
    },
    {
      id: "off-salida",
      title: "Fase 3 · Salida",
      subtitle: "Cierre humano y feedback",
      steps: [
        { id: 521, title: "Realizar entrevista de salida", owner: "RRHH", offsetDays: -1 },
        {
          id: 522,
          title: "Enviar encuesta de salida",
          owner: "RRHH",
          offsetDays: 1,
          automation: "Encuesta",
        },
        { id: 523, title: "Cerrar proceso de offboarding", owner: "RRHH", offsetDays: 3 },
      ],
    },
  ],
};

const offboardingEn: ChecklistTemplate = {
  phases: [
    {
      id: "off-inicio",
      title: "Phase 1 · Start of the process",
      subtitle: "Record and planning",
      steps: [
        { id: 501, title: "Record the exit date and reason", owner: "HR", offsetDays: -14 },
        { id: 502, title: "Define the handover plan", owner: "Lead", offsetDays: -13 },
      ],
    },
    {
      id: "off-cierre",
      title: "Phase 2 · Operational close",
      subtitle: "Administrative and technical close",
      steps: [
        { id: 511, title: "Arrange the return of equipment", owner: "IT", offsetDays: -2 },
        {
          id: 512,
          title: "Revoke access",
          owner: "IT",
          offsetDays: 0,
          automation: "Access workflow",
        },
        { id: 513, title: "Send the relevant documents", owner: "HR", offsetDays: 0 },
      ],
    },
    {
      id: "off-salida",
      title: "Phase 3 · Exit",
      subtitle: "Personal close and feedback",
      steps: [
        { id: 521, title: "Hold the exit interview", owner: "HR", offsetDays: -1 },
        {
          id: 522,
          title: "Send the exit survey",
          owner: "HR",
          offsetDays: 1,
          automation: "Survey",
        },
        { id: 523, title: "Close the offboarding process", owner: "HR", offsetDays: 3 },
      ],
    },
  ],
};

export const DEFAULT_TEMPLATES: Readonly<
  Record<ChecklistKind, Readonly<Record<TemplateLocale, ChecklistTemplate>>>
> = {
  onboarding: { es: onboardingEs, en: onboardingEn },
  offboarding: { es: offboardingEs, en: offboardingEn },
};
