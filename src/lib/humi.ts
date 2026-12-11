// Humi: automatic-answer assistant inside HUMA. First it offers the sections,
// then each section's tasks with their step by step; with "Otro" it interprets the question by
// keywords (all in the browser) and, if it does not understand, hands off to support.

import { translate } from "@/lib/i18n";

// HUMA's own contact addresses, the single place to change them (B4 T8). Administration
// ("¿Tenés alguna duda?", "Hablar con ventas", medio de pago) and Humi read them from here.
// They stay on the old shared mailbox until the own-domain mailboxes exist
// (docs/plan/PENDIENTES-USUARIO.md, B4 T8): then only these two values change.
export const SUPPORT_EMAIL = "opsbyhuma@gmail.com";
export const SALES_EMAIL = "opsbyhuma@gmail.com";

/** `mailto:` link (the user's own mail client, no Gmail compose window). */
export function mailtoHref(to: string, subject?: string, body?: string): string {
  const params = new URLSearchParams();
  if (subject) params.set("subject", subject);
  if (body) params.set("body", body);
  // mailto expects %20, not the "+" URLSearchParams uses for spaces.
  const query = params.toString().replace(/\+/g, "%20");
  return `mailto:${to}${query ? `?${query}` : ""}`;
}

export type HumiLink = { label: string; to: string; hash?: string };
export type HumiChoice =
  | { kind: "section"; id: string; label: string }
  | { kind: "task"; section: string; id: string; label: string }
  | { kind: "other"; label: string }
  | { kind: "menu"; label: string };
export type HumiReply = {
  text: string;
  steps?: string[];
  links?: HumiLink[];
  choices?: HumiChoice[];
  support?: boolean;
};
/** Live data to answer questions like "¿cuántas personas hay?". */
export type HumiContext = { active: number; upcoming: number; leaving: number; exits: number };

type GuideTask = {
  id: string;
  titleKey: string;
  keys: string[];
  stepKeys: string[];
  tipKey?: string;
  /** Where the task is done, when it is not the section's own page. */
  link?: { labelKey: string; to: string; hash?: string };
};
type GuideSection = {
  id: string;
  labelKey: string;
  to: string;
  introKey: string;
  keys: string[];
  tasks: GuideTask[];
};

/** Theme, language and menu: their block in the preferences of Mi cuenta. */
const accountPreference = (hash: "appearance" | "language" | "menu") => ({
  labelKey: "humi.goToAccount",
  to: "/dashboard/account",
  hash,
});

/** New hires: the same wizard opens from Payroll and from Records. */
const HIRE_STEPS = [
  "humi.hireSteps.s1",
  "humi.hireSteps.s2",
  "humi.hireSteps.s3",
  "humi.hireSteps.s4",
  "humi.hireSteps.s5",
];

export const GUIDE: GuideSection[] = [
  {
    id: "start",
    labelKey: "humi.guide.start.label",
    to: "/dashboard",
    introKey: "humi.guide.start.intro",
    keys: [
      "moverme",
      "navegar",
      "menu",
      "inicio",
      "empezar",
      "primeros pasos",
      "donde esta",
      "como llego",
      "como entro",
      "secciones",
    ],
    tasks: [
      {
        id: "navigate",
        titleKey: "humi.guide.start.tasks.navigate.title",
        keys: [
          "moverme",
          "navegar",
          "menu",
          "secciones",
          "como llego",
          "como entro",
          "donde esta",
          "ir a",
        ],
        stepKeys: [
          "humi.guide.start.tasks.navigate.steps.s1",
          "humi.guide.start.tasks.navigate.steps.s2",
          "humi.guide.start.tasks.navigate.steps.s3",
          "humi.guide.start.tasks.navigate.steps.s4",
        ],
        tipKey: "humi.guide.start.tasks.navigate.tip",
      },
      {
        id: "notifications",
        titleKey: "humi.guide.start.tasks.notifications.title",
        keys: ["notificacion", "notificaciones", "campana", "avisos", "alertas"],
        stepKeys: [
          "humi.guide.start.tasks.notifications.steps.s1",
          "humi.guide.start.tasks.notifications.steps.s2",
          "humi.guide.start.tasks.notifications.steps.s3",
        ],
      },
      {
        id: "logout",
        titleKey: "humi.guide.start.tasks.logout.title",
        keys: ["cerrar sesion", "salir", "logout", "desloguear"],
        stepKeys: ["humi.guide.start.tasks.logout.steps.s1"],
      },
    ],
  },
  {
    id: "overview",
    labelKey: "humi.guide.overview.label",
    to: "/dashboard",
    introKey: "humi.guide.overview.intro",
    keys: ["resumen", "inicio", "home", "dashboard", "panel principal", "novedades", "semana"],
    tasks: [
      {
        id: "read",
        titleKey: "humi.guide.overview.tasks.read.title",
        keys: [
          "resumen",
          "inicio",
          "panel principal",
          "novedades de la semana",
          "que muestra el inicio",
        ],
        stepKeys: [
          "humi.guide.overview.tasks.read.steps.s1",
          "humi.guide.overview.tasks.read.steps.s2",
          "humi.guide.overview.tasks.read.steps.s3",
          "humi.guide.overview.tasks.read.steps.s4",
        ],
      },
    ],
  },
  {
    id: "onboarding",
    labelKey: "humi.guide.onboarding.label",
    to: "/dashboard/onboarding",
    introKey: "humi.guide.onboarding.intro",
    keys: ["onboarding", "incorporacion", "ingreso", "ingresante", "bienvenida"],
    tasks: [
      {
        id: "hire",
        titleKey: "humi.guide.onboarding.tasks.hire.title",
        keys: [
          "alta",
          "dar de alta",
          "nuevo colaborador",
          "nueva persona",
          "agregar colaborador",
          "agregar empleado",
          "contratar",
          "nuevo ingreso",
          "cargar empleado",
          "sumar a alguien",
        ],
        stepKeys: HIRE_STEPS,
      },
      {
        id: "follow",
        titleKey: "humi.guide.onboarding.tasks.follow.title",
        keys: [
          "seguir onboarding",
          "avance",
          "checklist",
          "tareas pendientes",
          "marcar tarea",
          "completar tarea",
          "progreso",
        ],
        stepKeys: [
          "humi.guide.onboarding.tasks.follow.steps.s1",
          "humi.guide.onboarding.tasks.follow.steps.s2",
          "humi.guide.onboarding.tasks.follow.steps.s3",
          "humi.guide.onboarding.tasks.follow.steps.s4",
        ],
      },
      {
        id: "edit-checklist",
        titleKey: "humi.guide.onboarding.tasks.editChecklist.title",
        keys: [
          "nueva tarea",
          "nueva fase",
          "editar tarea",
          "editar fase",
          "personalizar checklist",
          "eliminar tarea",
          "fase",
        ],
        stepKeys: [
          "humi.guide.onboarding.tasks.editChecklist.steps.s1",
          "humi.guide.onboarding.tasks.editChecklist.steps.s2",
          "humi.guide.onboarding.tasks.editChecklist.steps.s3",
          "humi.guide.onboarding.tasks.editChecklist.steps.s4",
        ],
      },
      {
        id: "preboarding",
        titleKey: "humi.guide.onboarding.tasks.preboarding.title",
        keys: [
          "preboarding",
          "pre boarding",
          "link de pre",
          "link",
          "antes de ingresar",
          "que cargue sus datos",
          "documentacion del ingresante",
        ],
        stepKeys: [
          "humi.guide.onboarding.tasks.preboarding.steps.s1",
          "humi.guide.onboarding.tasks.preboarding.steps.s2",
          "humi.guide.onboarding.tasks.preboarding.steps.s3",
          "humi.guide.onboarding.tasks.preboarding.steps.s4",
        ],
      },
      {
        id: "start-upcoming",
        titleKey: "humi.guide.onboarding.tasks.startUpcoming.title",
        keys: ["iniciar onboarding", "proximo ingreso", "proximos ingresos", "arrancar onboarding"],
        stepKeys: [
          "humi.guide.onboarding.tasks.startUpcoming.steps.s1",
          "humi.guide.onboarding.tasks.startUpcoming.steps.s2",
          "humi.guide.onboarding.tasks.startUpcoming.steps.s3",
        ],
      },
    ],
  },
  {
    id: "payroll",
    labelKey: "humi.guide.payroll.peopleLabel",
    to: "/dashboard/people",
    introKey: "humi.guide.payroll.peopleIntro",
    keys: ["nomina", "colaboradores", "empleados", "lista", "personal", "equipo"],
    tasks: [
      {
        id: "search",
        titleKey: "humi.guide.payroll.tasks.search.title",
        keys: [
          "buscar",
          "filtrar",
          "encontrar",
          "filtro",
          "lista de empleados",
          "ver colaboradores",
        ],
        stepKeys: [
          "humi.guide.payroll.tasks.search.steps.s1",
          "humi.guide.payroll.tasks.search.steps.s2",
          "humi.guide.payroll.tasks.search.steps.s3",
          "humi.guide.payroll.tasks.search.steps.s4",
        ],
      },
      {
        id: "hire",
        titleKey: "humi.guide.payroll.tasks.hire.title",
        keys: ["agregar", "alta", "nuevo colaborador"],
        stepKeys: HIRE_STEPS,
      },
      {
        id: "offboard",
        titleKey: "humi.guide.payroll.tasks.offboard.title",
        keys: [
          "baja",
          "dar de baja",
          "desvincular",
          "despido",
          "renuncia",
          "egreso",
          "se va",
          "desvinculacion",
        ],
        stepKeys: [
          "humi.guide.payroll.tasks.offboard.steps.s1",
          "humi.guide.payroll.tasks.offboard.steps.s2",
          "humi.guide.payroll.tasks.offboard.steps.s3",
          "humi.guide.payroll.tasks.offboard.steps.s4",
        ],
      },
      {
        id: "cancel-exit",
        titleKey: "humi.guide.payroll.tasks.cancelExit.title",
        keys: ["cancelar baja", "anular baja", "deshacer baja", "frenar baja"],
        stepKeys: [
          "humi.guide.payroll.tasks.cancelExit.steps.s1",
          "humi.guide.payroll.tasks.cancelExit.steps.s2",
          "humi.guide.payroll.tasks.cancelExit.steps.s3",
        ],
      },
      {
        id: "reactivate",
        titleKey: "humi.guide.payroll.tasks.reactivate.title",
        keys: ["reactivar", "volver a contratar", "recontratar", "reincorporar", "vuelve"],
        stepKeys: [
          "humi.guide.payroll.tasks.reactivate.steps.s1",
          "humi.guide.payroll.tasks.reactivate.steps.s2",
          "humi.guide.payroll.tasks.reactivate.steps.s3",
        ],
      },
      {
        id: "csv",
        titleKey: "humi.guide.payroll.tasks.csv.title",
        keys: ["csv", "exportar", "excel", "descargar nomina", "descargar lista", "planilla"],
        stepKeys: [
          "humi.guide.payroll.tasks.csv.steps.s1",
          "humi.guide.payroll.tasks.csv.steps.s2",
        ],
      },
    ],
  },
  {
    id: "records",
    labelKey: "humi.guide.records.peopleLabel",
    to: "/dashboard/people",
    introKey: "humi.guide.records.peopleIntro",
    keys: ["legajo", "legajos", "ficha", "carpeta", "archivo", "documentacion personal"],
    tasks: [
      {
        id: "view",
        titleKey: "humi.guide.records.tasks.view.title",
        keys: ["ver legajo", "ficha", "datos personales", "contacto de emergencia", "abrir legajo"],
        stepKeys: [
          "humi.guide.records.tasks.view.steps.s1",
          "humi.guide.records.tasks.view.steps.s2",
          "humi.guide.records.tasks.view.steps.s3",
        ],
      },
      {
        id: "upload",
        titleKey: "humi.guide.records.tasks.upload.title",
        keys: [
          "cargar",
          "subir",
          "adjuntar",
          "cargar archivo",
          "subir documento",
          "dni",
          "contrato",
          "recibo",
          "certificado",
        ],
        stepKeys: [
          "humi.guide.records.tasks.upload.steps.s1",
          "humi.guide.records.tasks.upload.steps.s2",
          "humi.guide.records.tasks.upload.steps.s3",
        ],
        tipKey: "humi.guide.records.tasks.upload.tip",
      },
      {
        id: "folder",
        titleKey: "humi.guide.records.tasks.folder.title",
        keys: ["carpeta", "crear carpeta", "nueva carpeta", "ordenar documentos"],
        stepKeys: [
          "humi.guide.records.tasks.folder.steps.s1",
          "humi.guide.records.tasks.folder.steps.s2",
          "humi.guide.records.tasks.folder.steps.s3",
        ],
      },
      {
        id: "files",
        titleKey: "humi.guide.records.tasks.files.title",
        keys: ["ver documento", "descargar documento", "abrir archivo", "bajar archivo"],
        stepKeys: [
          "humi.guide.records.tasks.files.steps.s1",
          "humi.guide.records.tasks.files.steps.s2",
        ],
      },
      {
        id: "sheet",
        titleKey: "humi.guide.records.tasks.sheet.title",
        keys: ["descargar ficha", "descargar legajo", "imprimir legajo", "pdf del legajo"],
        stepKeys: [
          "humi.guide.records.tasks.sheet.steps.s1",
          "humi.guide.records.tasks.sheet.steps.s2",
        ],
      },
    ],
  },
  {
    id: "documents",
    labelKey: "humi.guide.documents.label",
    to: "/dashboard/documents",
    introKey: "humi.guide.documents.intro",
    keys: ["documento", "documentos", "firma", "firmar", "firmas"],
    tasks: [
      {
        id: "send",
        titleKey: "humi.guide.documents.tasks.send.title",
        keys: [
          "enviar a firmar",
          "firma",
          "firmar",
          "nuevo documento",
          "mandar documento",
          "subir pdf",
        ],
        stepKeys: [
          "humi.guide.documents.tasks.send.steps.s1",
          "humi.guide.documents.tasks.send.steps.s2",
          "humi.guide.documents.tasks.send.steps.s3",
          "humi.guide.documents.tasks.send.steps.s4",
          "humi.guide.documents.tasks.send.steps.s5",
        ],
      },
      {
        id: "track",
        titleKey: "humi.guide.documents.tasks.track.title",
        keys: ["pendientes", "estado", "seguimiento", "firmados", "vencido", "quien firmo"],
        stepKeys: [
          "humi.guide.documents.tasks.track.steps.s1",
          "humi.guide.documents.tasks.track.steps.s2",
        ],
      },
      {
        id: "remind",
        titleKey: "humi.guide.documents.tasks.remind.title",
        keys: ["recordatorio", "reenviar", "recordar", "insistir"],
        stepKeys: [
          "humi.guide.documents.tasks.remind.steps.s1",
          "humi.guide.documents.tasks.remind.steps.s2",
        ],
      },
      {
        id: "signed",
        titleKey: "humi.guide.documents.tasks.signed.title",
        keys: ["marcar firmado", "ya firmo", "cancelar documento", "anular envio"],
        stepKeys: [
          "humi.guide.documents.tasks.signed.steps.s1",
          "humi.guide.documents.tasks.signed.steps.s2",
          "humi.guide.documents.tasks.signed.steps.s3",
        ],
      },
    ],
  },
  {
    id: "offboarding",
    labelKey: "humi.guide.offboarding.label",
    to: "/dashboard/offboarding",
    introKey: "humi.guide.offboarding.intro",
    keys: ["offboarding", "salida", "salidas", "egreso", "bajas en curso"],
    tasks: [
      {
        id: "start",
        titleKey: "humi.guide.offboarding.tasks.start.title",
        keys: ["iniciar baja", "dar de baja", "desvincular", "renuncia"],
        stepKeys: [
          "humi.guide.offboarding.tasks.start.steps.s1",
          "humi.guide.offboarding.tasks.start.steps.s2",
          "humi.guide.offboarding.tasks.start.steps.s3",
        ],
      },
      {
        id: "follow",
        titleKey: "humi.guide.offboarding.tasks.follow.title",
        keys: [
          "seguir baja",
          "checklist de salida",
          "tareas de salida",
          "marcar tarea",
          "bajas en curso",
        ],
        stepKeys: [
          "humi.guide.offboarding.tasks.follow.steps.s1",
          "humi.guide.offboarding.tasks.follow.steps.s2",
          "humi.guide.offboarding.tasks.follow.steps.s3",
        ],
      },
      {
        id: "edit-checklist",
        titleKey: "humi.guide.offboarding.tasks.editChecklist.title",
        keys: [
          "nueva tarea",
          "nueva fase",
          "asignar tarea",
          "editar tarea",
          "editar fase",
          "eliminar tarea",
        ],
        stepKeys: [
          "humi.guide.offboarding.tasks.editChecklist.steps.s1",
          "humi.guide.offboarding.tasks.editChecklist.steps.s2",
          "humi.guide.offboarding.tasks.editChecklist.steps.s3",
          "humi.guide.offboarding.tasks.editChecklist.steps.s4",
        ],
      },
      {
        id: "cancel",
        titleKey: "humi.guide.offboarding.tasks.cancel.title",
        keys: ["cancelar baja", "anular baja", "se queda"],
        stepKeys: [
          "humi.guide.offboarding.tasks.cancel.steps.s1",
          "humi.guide.offboarding.tasks.cancel.steps.s2",
        ],
      },
    ],
  },
  {
    id: "calendar",
    labelKey: "humi.guide.calendar.label",
    to: "/dashboard/calendar",
    introKey: "humi.guide.calendar.intro",
    keys: ["calendario", "calendarios", "evento", "eventos", "agenda", "fecha"],
    tasks: [
      {
        id: "browse",
        titleKey: "humi.guide.calendar.tasks.browse.title",
        keys: [
          "ver calendario",
          "cumpleanos",
          "aniversario",
          "proximos eventos",
          "este mes",
          "feriado",
        ],
        stepKeys: [
          "humi.guide.calendar.tasks.browse.steps.s1",
          "humi.guide.calendar.tasks.browse.steps.s2",
          "humi.guide.calendar.tasks.browse.steps.s3",
        ],
      },
      {
        id: "add",
        titleKey: "humi.guide.calendar.tasks.add.title",
        keys: ["agregar evento", "nuevo evento", "crear evento", "reunion", "agendar"],
        stepKeys: [
          "humi.guide.calendar.tasks.add.steps.s1",
          "humi.guide.calendar.tasks.add.steps.s2",
          "humi.guide.calendar.tasks.add.steps.s3",
        ],
      },
      {
        id: "edit",
        titleKey: "humi.guide.calendar.tasks.edit.title",
        keys: ["editar evento", "borrar evento", "eliminar evento", "mover evento"],
        stepKeys: [
          "humi.guide.calendar.tasks.edit.steps.s1",
          "humi.guide.calendar.tasks.edit.steps.s2",
        ],
      },
      {
        id: "greet",
        titleKey: "humi.guide.calendar.tasks.greet.title",
        keys: ["saludo", "felicitar", "saludar", "bienvenida", "despedida"],
        stepKeys: [
          "humi.guide.calendar.tasks.greet.steps.s1List",
          "humi.guide.calendar.tasks.greet.steps.s2",
        ],
      },
    ],
  },
  {
    id: "analytics",
    labelKey: "humi.guide.analytics.label",
    to: "/dashboard/analytics",
    introKey: "humi.guide.analytics.intro",
    keys: ["analytics", "metricas", "indicadores", "kpi", "reporte", "estadisticas", "graficos"],
    tasks: [
      {
        id: "read",
        titleKey: "humi.guide.analytics.tasks.read.title",
        keys: [
          "indicadores",
          "rotacion",
          "turnover",
          "antiguedad",
          "kpi",
          "metricas",
          "que significa",
        ],
        stepKeys: [
          "humi.guide.analytics.tasks.read.steps.s1",
          "humi.guide.analytics.tasks.read.steps.s2",
          "humi.guide.analytics.tasks.read.steps.s3",
        ],
      },
      {
        id: "filter",
        titleKey: "humi.guide.analytics.tasks.filter.title",
        keys: ["filtrar", "periodo", "mes", "ano", "area", "desde", "hasta"],
        stepKeys: [
          "humi.guide.analytics.tasks.filter.steps.s1",
          "humi.guide.analytics.tasks.filter.steps.s2",
          "humi.guide.analytics.tasks.filter.steps.s3",
        ],
      },
      {
        id: "download",
        titleKey: "humi.guide.analytics.tasks.download.title",
        keys: ["descargar", "exportar", "pdf", "csv", "reporte", "resumen completo"],
        stepKeys: [
          "humi.guide.analytics.tasks.download.steps.s1",
          "humi.guide.analytics.tasks.download.steps.s2",
          "humi.guide.analytics.tasks.download.steps.s3",
        ],
      },
    ],
  },
  {
    id: "surveys",
    labelKey: "humi.guide.surveys.label",
    to: "/dashboard/surveys",
    introKey: "humi.guide.surveys.intro",
    keys: ["encuesta", "encuestas", "clima", "enps", "pulso", "feedback"],
    tasks: [
      {
        id: "launch",
        titleKey: "humi.guide.surveys.tasks.launch.title",
        keys: [
          "lanzar",
          "lanzo",
          "lanzar una",
          "enviar encuesta",
          "mandar encuesta",
          "utilizar",
          "clima",
          "pulso",
        ],
        stepKeys: [
          "humi.guide.surveys.tasks.launch.steps.s1",
          "humi.guide.surveys.tasks.launch.steps.s2",
          "humi.guide.surveys.tasks.launch.steps.s3Real",
          "humi.guide.surveys.tasks.launch.steps.s4Real",
        ],
      },
      {
        id: "create",
        titleKey: "humi.guide.surveys.tasks.create.title",
        keys: [
          "crear encuesta",
          "nueva encuesta",
          "preguntas",
          "armar encuesta",
          "editar encuesta",
        ],
        stepKeys: [
          "humi.guide.surveys.tasks.create.steps.s1",
          "humi.guide.surveys.tasks.create.steps.s2",
          "humi.guide.surveys.tasks.create.steps.s3",
        ],
      },
      {
        id: "close",
        titleKey: "humi.guide.surveys.tasks.close.title",
        keys: ["cerrar encuesta", "en curso", "finalizadas", "terminar encuesta"],
        stepKeys: [
          "humi.guide.surveys.tasks.close.steps.s1",
          "humi.guide.surveys.tasks.close.steps.s2Real",
        ],
      },
      {
        id: "results",
        titleKey: "humi.guide.surveys.tasks.results.title",
        keys: ["resultados", "respuestas", "insights", "participacion"],
        stepKeys: [
          "humi.guide.surveys.tasks.results.steps.s1",
          "humi.guide.surveys.tasks.results.steps.s2Real",
        ],
        tipKey: "humi.guide.surveys.tasks.results.tipReal",
      },
    ],
  },
  {
    id: "templates",
    labelKey: "humi.guide.templates.label",
    to: "/dashboard/templates",
    introKey: "humi.guide.templates.intro",
    keys: ["plantilla", "plantillas", "mail", "mails", "correo", "email", "comunicado"],
    tasks: [
      {
        id: "use",
        titleKey: "humi.guide.templates.tasks.use.title",
        keys: ["usar plantilla", "utilizar", "mandar mail", "enviar mail", "gmail", "comunicado"],
        stepKeys: [
          "humi.guide.templates.tasks.use.steps.s1",
          "humi.guide.templates.tasks.use.steps.s2",
          "humi.guide.templates.tasks.use.steps.s3",
        ],
      },
      {
        id: "create",
        titleKey: "humi.guide.templates.tasks.create.title",
        keys: ["crear plantilla", "nueva plantilla", "variables", "modelo"],
        stepKeys: [
          "humi.guide.templates.tasks.create.steps.s1",
          "humi.guide.templates.tasks.create.steps.s2",
          "humi.guide.templates.tasks.create.steps.s3",
          "humi.guide.templates.tasks.create.steps.s4",
        ],
      },
      {
        id: "edit",
        titleKey: "humi.guide.templates.tasks.edit.title",
        keys: ["editar plantilla", "eliminar plantilla", "borrar plantilla", "duplicar"],
        stepKeys: [
          "humi.guide.templates.tasks.edit.steps.s1",
          "humi.guide.templates.tasks.edit.steps.s2",
        ],
      },
    ],
  },
  {
    id: "admin",
    labelKey: "humi.guide.admin.label",
    to: "/dashboard/admin",
    introKey: "humi.guide.admin.intro",
    keys: ["administracion", "admin", "usuarios", "permisos", "accesos", "plan"],
    tasks: [
      {
        id: "invite",
        titleKey: "humi.guide.admin.tasks.invite.title",
        keys: ["invitar", "agregar administrador", "nuevo usuario", "dar acceso", "sumar usuario"],
        stepKeys: [
          "humi.guide.admin.tasks.invite.steps.s1",
          "humi.guide.admin.tasks.invite.steps.s2",
          "humi.guide.admin.tasks.invite.steps.s3",
        ],
        tipKey: "humi.guide.admin.tasks.invite.tip",
      },
      {
        id: "permissions",
        titleKey: "humi.guide.admin.tasks.permissions.title",
        keys: ["permisos", "editar permisos", "rol", "que puede ver", "modulos"],
        stepKeys: [
          "humi.guide.admin.tasks.permissions.steps.s1",
          "humi.guide.admin.tasks.permissions.steps.s2",
          "humi.guide.admin.tasks.permissions.steps.s3",
        ],
      },
      {
        id: "remove",
        titleKey: "humi.guide.admin.tasks.remove.title",
        keys: ["quitar acceso", "eliminar usuario", "sacar acceso", "borrar usuario"],
        stepKeys: ["humi.guide.admin.tasks.remove.steps.s1"],
      },
      {
        id: "plan",
        titleKey: "humi.guide.admin.tasks.plan.title",
        keys: [
          "plan",
          "cambiar plan",
          "precio",
          "precios",
          "suscripcion",
          "upgrade",
          "esencial",
          "pro",
          "huma+",
          "empresas",
        ],
        stepKeys: [
          "humi.guide.admin.tasks.plan.steps.s1",
          "humi.guide.admin.tasks.plan.steps.s2",
          "humi.guide.admin.tasks.plan.steps.s3",
        ],
      },
    ],
  },
  {
    id: "settings",
    labelKey: "humi.guide.settings.label",
    // "Ir a Ajustes" goes to Ajustes (its index sends someone without company or module settings
    // to Mi cuenta); theme, language and menu live in Mi cuenta (PL-08), so those tasks link there.
    to: "/dashboard/settings",
    introKey: "humi.guide.settings.intro",
    keys: ["ajustes", "configuracion", "preferencias", "personalizar"],
    tasks: [
      {
        id: "theme",
        titleKey: "humi.guide.settings.tasks.theme.title",
        link: accountPreference("appearance"),
        keys: ["modo oscuro", "modo claro", "tema", "dark", "oscuro"],
        stepKeys: [
          "humi.guide.settings.tasks.theme.steps.s1",
          "humi.guide.settings.tasks.theme.steps.s2",
        ],
      },
      {
        id: "language",
        titleKey: "humi.guide.settings.tasks.language.title",
        link: accountPreference("language"),
        keys: ["idioma", "ingles", "english", "espanol", "lenguaje"],
        stepKeys: [
          "humi.guide.settings.tasks.language.steps.s1",
          "humi.guide.settings.tasks.language.steps.s2",
        ],
      },
      {
        id: "menu",
        titleKey: "humi.guide.settings.tasks.menu.title",
        link: accountPreference("menu"),
        keys: ["personalizar menu", "ordenar menu", "ocultar seccion", "reordenar", "menu lateral"],
        stepKeys: [
          "humi.guide.settings.tasks.menu.steps.s1",
          "humi.guide.settings.tasks.menu.steps.s2",
          "humi.guide.settings.tasks.menu.steps.s3",
        ],
      },
      {
        id: "brand",
        titleKey: "humi.guide.settings.tasks.brand.title",
        keys: ["logo", "nombre de la empresa", "marca", "subir logo", "empresa"],
        stepKeys: [
          "humi.guide.settings.tasks.brand.steps.s1",
          "humi.guide.settings.tasks.brand.steps.s2",
          "humi.guide.settings.tasks.brand.steps.s3",
        ],
      },
    ],
  },
];

const menuChoices = (): HumiChoice[] => [
  ...GUIDE.map((s): HumiChoice => ({ kind: "section", id: s.id, label: translate(s.labelKey) })),
  { kind: "other", label: translate("humi.menu.other") },
];
const back = (): HumiChoice => ({ kind: "menu", label: translate("humi.menu.back") });

/** First message of the chat, in the active language. */
export function humiGreeting(): HumiReply {
  return { text: translate("humi.greeting"), choices: menuChoices() };
}

export const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9@ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const sectionById = (id: string) => GUIDE.find((s) => s.id === id);
const goTo = (s: GuideSection): HumiLink => ({
  label: translate("humi.goTo", { section: translate(s.labelKey) }),
  to: s.to,
});

export function menuReply(): HumiReply {
  return { text: translate("humi.menu.prompt"), choices: menuChoices() };
}

export function otherReply(): HumiReply {
  return { text: translate("humi.otherPrompt") };
}

export function sectionReply(id: string): HumiReply {
  const s = sectionById(id);
  if (!s) return menuReply();
  return {
    text: translate("humi.sectionPrompt", { intro: translate(s.introKey) }),
    choices: [
      ...s.tasks.map(
        (t): HumiChoice => ({
          kind: "task",
          section: s.id,
          id: t.id,
          label: translate(t.titleKey),
        }),
      ),
      back(),
    ],
    links: [goTo(s)],
  };
}

export function taskReply(sectionId: string, taskId: string): HumiReply {
  const s = sectionById(sectionId);
  const t = s?.tasks.find((x) => x.id === taskId);
  if (!s || !t) return menuReply();
  const others = s.tasks
    .filter((x) => x.id !== t.id)
    .slice(0, 3)
    .map(
      (x): HumiChoice => ({ kind: "task", section: s.id, id: x.id, label: translate(x.titleKey) }),
    );
  const steps = t.stepKeys.map((k) => translate(k));
  return {
    text: translate("humi.taskHeading", { title: translate(t.titleKey) }),
    steps: t.tipKey ? [...steps, `💡 ${translate(t.tipKey)}`] : steps,
    links: [
      t.link ? { label: translate(t.link.labelKey), to: t.link.to, hash: t.link.hash } : goTo(s),
    ],
    choices: [...others, back()],
  };
}

// General chat (greetings, live data, support) that is not a section's step by step.
// Keywords stay in Spanish: they match what people type, they are not UI text.
type SmallTalk = { id: string; keys: string[]; reply: (ctx?: HumiContext) => HumiReply };
const SMALL_TALK: SmallTalk[] = [
  {
    id: "greeting",
    keys: ["hola", "buen dia", "buenas", "buenas tardes", "buenas noches", "hey", "que tal"],
    reply: () => ({ text: translate("humi.smallTalk.greeting"), choices: [back()] }),
  },
  {
    id: "thanks",
    keys: ["gracias", "genial", "perfecto", "buenisimo", "joya", "excelente", "listo"],
    reply: () => ({ text: translate("humi.smallTalk.thanks"), choices: [back()] }),
  },
  {
    id: "about",
    keys: [
      "quien sos",
      "que sos",
      "humi",
      "que podes hacer",
      "ayuda",
      "como funciona",
      "que es huma",
      "que hace huma",
    ],
    reply: () => ({ text: translate("humi.smallTalk.about"), choices: menuChoices() }),
  },
  {
    id: "headcount",
    keys: [
      "cuantas personas",
      "cuantos empleados",
      "cuantos colaboradores",
      "cuanta gente",
      "headcount",
      "tamano del equipo",
      "cuantos somos",
    ],
    reply: (c) => ({
      text: c
        ? translate("humi.smallTalk.headcount", {
            active: c.active,
            upcoming: c.upcoming,
            leavingNote: c.leaving
              ? translate("humi.smallTalk.headcountLeaving", { leaving: c.leaving })
              : "",
          })
        : translate("humi.smallTalk.headcountNoData"),
      links: [
        { label: translate("humi.smallTalk.goToPeople"), to: "/dashboard/people" },
        { label: translate("humi.smallTalk.goToAnalytics"), to: "/dashboard/analytics" },
      ],
    }),
  },
  {
    id: "support",
    keys: [
      "soporte",
      "persona real",
      "humano",
      "hablar con alguien",
      "contacto",
      "no funciona",
      "problema",
      "bug",
      "reclamo",
      "falla",
    ],
    reply: () => ({
      text: translate("humi.smallTalk.support", { email: SUPPORT_EMAIL }),
      support: true,
    }),
  },
];

const fallback = (): HumiReply => ({
  text: translate("humi.fallback", { email: SUPPORT_EMAIL }),
  support: true,
  choices: [back()],
});

/** Adds points for each keyword present; longer phrases weigh more. */
function score(q: string, keys: string[]) {
  return keys.reduce(
    (s, k) =>
      q.includes(` ${k} `) || (k.length > 5 && q.includes(k)) ? s + k.split(" ").length : s,
    0,
  );
}

/** The task title also counts as a keyword, in Spanish and in the active language. */
function titleKeywords(t: GuideTask) {
  return [
    ...new Set([
      normalize(translate(t.titleKey, undefined, "es")),
      normalize(translate(t.titleKey)),
    ]),
  ];
}

/** Interprets a free-form question: finds the best matching step by step, or general chat. */
export function humiReply(question: string, ctx?: HumiContext): HumiReply & { intent: string } {
  const q = ` ${normalize(question)} `;
  let best: { intent: string; points: number; reply: () => HumiReply } = {
    intent: "fallback",
    points: 0,
    reply: fallback,
  };
  const consider = (intent: string, points: number, reply: () => HumiReply) => {
    if (points > best.points) best = { intent, points, reply };
  };
  for (const t of SMALL_TALK) consider(t.id, score(q, t.keys), () => t.reply(ctx));
  for (const s of GUIDE) {
    // The section name adds a bit to its tasks, so "cancelar baja en offboarding" goes to Offboarding.
    const sectionPoints = score(q, s.keys) * 0.5;
    for (const t of s.tasks) {
      const own = score(q, [...t.keys, ...titleKeywords(t)]);
      if (own) consider(`${s.id}/${t.id}`, own + sectionPoints, () => taskReply(s.id, t.id));
    }
    // If it only names the section ("encuestas"), show its options.
    consider(`section:${s.id}`, sectionPoints * 2 - 0.25, () => sectionReply(s.id));
  }
  return { ...best.reply(), intent: best.intent };
}
