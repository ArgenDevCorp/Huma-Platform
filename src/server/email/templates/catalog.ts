/**
 * Catalog of mail templates offered to every organization (B4 design §8, T5): the 14
 * originals and the 3 HUMA models that used to live in `localStorage`. A catalog entry is
 * copied into `email_templates` (`copy_email_template`) the first time a company sends or
 * edits it, so the queue only ever sends rows of the company. Server only: the client gets
 * the catalog through `listEmailTemplatesFn` and never passes catalog content to the RPC.
 *
 * Keys follow `^[a-z0-9_.-]{1,64}$`; HUMA models start with `huma.` (the RPC stores them
 * as kind `huma`).
 */
export type CatalogTemplate = {
  key: string;
  name: string;
  desc: string;
  subject: string;
  body: string;
  huma: boolean;
};

export const EMAIL_TEMPLATE_CATALOG: readonly CatalogTemplate[] = [
  {
    key: "doc_request",
    name: "MAIL DE DOCUMENTACIÓN",
    desc: "Pedido de documentación personal",
    subject: "Necesitamos tu documentación para completar tu legajo, {{nombre}}",
    body: "Hola {{nombre}},\n\nPara completar tu legajo en {{empresa}} necesitamos que nos envíes la siguiente documentación:\n\n- DNI (frente y dorso)\n- CUIL\n- Foto tipo carnet\n- Título / constancia de estudios (si aplica)\n- CBU para acreditación de haberes\n\nPodés cargar los archivos respondiendo este correo o a través del portal de {{empresa}}.\n\nAgradecemos que puedas enviarlos a la brevedad para no demorar el proceso.\n\nAnte cualquier duda, quedamos a disposición.\n\n{{firma_rrhh}}",
    huma: false,
  },
  {
    key: "welcome",
    name: "Mail de bienvenida",
    desc: "Da la bienvenida a un nuevo colaborador.",
    subject: "¡Bienvenido/a a {{empresa}}, {{nombre}}!",
    body: "Hola {{nombre}},\n\nTe damos la bienvenida a {{empresa}}. Nos alegra que te sumes al equipo de {{area}} como {{puesto}}.\n\nTu primer día será el {{fecha}} a las {{hora}} en {{ubicacion}}.\n\n{{firma_rrhh}}",
    huma: false,
  },
  {
    key: "offboarding",
    name: "Offboarding",
    desc: "Comunicación de baja de colaborador.",
    subject: "Despedida de {{nombre}} {{apellido}}",
    body: "Hola equipo,\n\nQueremos comunicarles que el {{fecha}} será el último día de {{nombre}} {{apellido}} en {{empresa}}.\n\nAgradecemos el compromiso y les deseamos lo mejor en esta nueva etapa.\n\n{{firma_rrhh}}",
    huma: false,
  },
  {
    key: "birthday",
    name: "Cumpleaños",
    desc: "Saludo de cumpleaños automático.",
    subject: "¡Feliz cumple, {{nombre}}!",
    body: "Hola {{nombre}},\n\nTodo el equipo de {{empresa}} te desea un muy feliz cumpleaños. ¡Que tengas un gran día!\n\n{{firma_rrhh}}",
    huma: false,
  },
  {
    key: "anniversary",
    name: "Aniversario",
    desc: "Aniversario laboral del colaborador.",
    subject: "¡Feliz aniversario en {{empresa}}!",
    body: "Hola {{nombre}},\n\nHoy celebramos un año más de tu recorrido en {{empresa}}. Gracias por tu compromiso con el equipo de {{area}}.\n\n{{firma_rrhh}}",
    huma: false,
  },
  {
    key: "first_month",
    name: "Primer mes",
    desc: "Feedback y check-in del primer mes.",
    subject: "¿Cómo fue tu primer mes en {{empresa}}?",
    body: "Hola {{nombre}},\n\nSe cumplió tu primer mes en {{empresa}}. Nos encantaría conocer tu experiencia: {{enlace_encuesta}}\n\n{{firma_rrhh}}",
    huma: false,
  },
  {
    key: "event",
    name: "Aviso de evento",
    desc: "Invitación a evento de la empresa.",
    subject: "Te invitamos: {{nombre_evento}}",
    body: "Hola {{nombre}},\n\nTe invitamos a {{nombre_evento}} el {{fecha}} a las {{hora}} en {{ubicacion}}.\n\nSumate acá: {{enlace_evento}}\n\n{{firma_rrhh}}",
    huma: false,
  },
  {
    key: "doc_reminder",
    name: "Recordatorio documentación",
    desc: "Recuerda cargar documentación pendiente.",
    subject: "Documentación pendiente",
    body: "Hola {{nombre}},\n\nAún tenemos pendientes algunos documentos para completar tu legajo en {{empresa}}. ¿Podrías cargarlos en los próximos días?\n\n{{firma_rrhh}}",
    huma: false,
  },
  {
    key: "onboarding_confirm",
    name: "Confirmación onboarding",
    desc: "Confirma el inicio del proceso de onboarding.",
    subject: "Confirmación de onboarding · {{empresa}}",
    body: "Hola {{nombre}},\n\nConfirmamos el inicio de tu proceso de onboarding en {{empresa}} el {{fecha}}.\n\n{{firma_rrhh}}",
    huma: false,
  },
  {
    key: "survey_reminder",
    name: "Recordatorio encuesta",
    desc: "Invita a responder una encuesta activa.",
    subject: "Tu opinión importa",
    body: "Hola {{nombre}},\n\nTe recordamos que la encuesta de {{empresa}} sigue abierta. Podés responderla acá: {{enlace_encuesta}}\n\n{{firma_rrhh}}",
    huma: false,
  },
  {
    key: "promotion",
    name: "Felicitación ascenso",
    desc: "Anuncia un ascenso o promoción.",
    subject: "¡Felicitaciones, {{nombre}}!",
    body: "Hola {{nombre}},\n\nQueremos felicitarte por tu nuevo rol como {{puesto}} en {{empresa}}. Éxitos en esta nueva etapa.\n\n{{firma_rrhh}}",
    huma: false,
  },
  {
    key: "training",
    name: "Capacitación obligatoria",
    desc: "Aviso de capacitación mandatoria.",
    subject: "Capacitación obligatoria: {{nombre_evento}}",
    body: "Hola {{nombre}},\n\nTe recordamos que la capacitación {{nombre_evento}} es obligatoria y se realizará el {{fecha}} a las {{hora}}.\n\n{{firma_rrhh}}",
    huma: false,
  },
  {
    key: "performance_review",
    name: "Evaluación de desempeño",
    desc: "Convocatoria a evaluación de desempeño.",
    subject: "Evaluación de desempeño · {{empresa}}",
    body: "Hola {{nombre}},\n\nSe abrió el ciclo de evaluación de desempeño. Podés completarla hasta el {{fecha}}.\n\n{{firma_rrhh}}",
    huma: false,
  },
  {
    key: "benefits",
    name: "Comunicación de beneficios",
    desc: "Informa nuevos beneficios corporativos.",
    subject: "Nuevos beneficios en {{empresa}}",
    body: "Hola {{nombre}},\n\nQueremos contarte sobre los nuevos beneficios disponibles para el equipo de {{area}} en {{empresa}}.\n\n{{firma_rrhh}}",
    huma: false,
  },
  {
    key: "huma.onboarding_full",
    name: "Onboarding completo HUMA",
    desc: "Modelo de HUMA para dar la bienvenida con checklist inicial.",
    subject: "¡Bienvenido/a a {{empresa}}, {{nombre}}! 🎉",
    body: "Hola {{nombre}},\n\n¡Bienvenido/a a {{empresa}}! Este es tu recorrido de onboarding sugerido por HUMA.\n\n1. Completá tus datos personales\n2. Subí tu documentación\n3. Conocé a tu equipo de {{area}}\n\n{{firma_rrhh}}",
    huma: true,
  },
  {
    key: "huma.doc_request",
    name: "Solicitud de documentación HUMA",
    desc: "Modelo estándar de HUMA para pedir documentación.",
    subject: "Documentación necesaria para tu legajo",
    body: "Hola {{nombre}},\n\nDesde {{empresa}} te solicitamos que completes la carga de tu documentación personal para avanzar con tu legajo.\n\nGracias por tu colaboración.\n\n{{firma_rrhh}}",
    huma: true,
  },
  {
    key: "huma.exit_survey",
    name: "Encuesta de salida HUMA",
    desc: "Modelo de HUMA para procesos de offboarding.",
    subject: "Tu opinión nos ayuda a mejorar",
    body: "Hola {{nombre}},\n\nAntes de tu salida de {{empresa}}, nos gustaría conocer tu experiencia: {{enlace_encuesta}}\n\nGracias por tu tiempo.\n\n{{firma_rrhh}}",
    huma: true,
  },
];

export function catalogTemplate(key: string): CatalogTemplate | undefined {
  return EMAIL_TEMPLATE_CATALOG.find((t) => t.key === key);
}
