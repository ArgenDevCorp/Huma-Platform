export default {
  title: "Alertas al líder",
  description:
    "Avisos por mail al líder de cada persona en hitos de su equipo, con un mensaje de feedback sugerido. El líder no necesita ser usuario: el mail va a su mail laboral.",
  loading: "Cargando alertas…",
  error: "No pudimos cargar las alertas al líder.",
  saved: "Alerta guardada",
  invalidLeadDays: "Los días de anticipación van de 0 a {max}.",
  timezoneNote: "Se envían a la hora elegida en la zona horaria de la empresa ({timezone}).",
  withoutLeader_one:
    "{count} persona activa no tiene un líder con mail laboral: no recibe alertas.",
  withoutLeader_other:
    "{count} personas activas no tienen un líder con mail laboral: no reciben alertas.",
  allWithLeader: "Todas las personas activas tienen un líder con mail laboral.",
  milestones: {
    first_month: "Primer mes",
    three_months: "Tres meses",
    work_anniversary: "Aniversario laboral",
    birthday: "Cumpleaños",
    probation_end: "Fin del período de prueba",
    onboarding_check_in: "Check-in de onboarding para conversar",
  },
  milestoneHints: {
    first_month: "Al cumplirse un mes desde la fecha de ingreso.",
    three_months: "Al cumplirse tres meses desde la fecha de ingreso.",
    work_anniversary: "Cada año en la fecha de ingreso.",
    birthday: "En la fecha de cumpleaños (sin mostrar la edad).",
    probation_end:
      "Solo relación de dependencia. Usa la fecha de fin de prueba del legajo o, si no hay, la fecha de ingreso más los meses de prueba de la empresa.",
    onboarding_check_in:
      "Cuando el check-in de onboarding de una persona de su equipo muestra temas que conviene conversar. Ojo: cada aviso sale porque alguien respondió algo que conviene conversar. El mail no incluye respuestas ni motivos, y no sale si el tema puede ser el propio líder. Como mucho uno cada 30 días por persona.",
  },
  fields: {
    enabled: "Activa",
    leadDays: "Días de anticipación",
    sendHour: "Hora de envío",
    template: "Mensaje",
  },
  suggestedTemplate: "Mensaje sugerido de HUMA",
  probation: {
    title: "Período de prueba",
    months: "Meses de prueba por defecto",
    hint: "LCT art. 92 bis: 6 meses para el contrato por tiempo indeterminado. Es una ayuda de recordatorio, no un cálculo legal.",
    save: "Guardar",
    saved: "Período de prueba guardado",
  },
  recent: {
    title: "Últimos envíos",
    empty: "Todavía no se envió ninguna alerta.",
    milestone: "Hito",
    employee: "Persona",
    leader: "Líder",
    date: "Fecha del hito",
    sentAt: "Enviado",
  },
  record: {
    title: "Fin del período de prueba",
    hint: "Opcional: pisa el cálculo con los meses de prueba de la empresa.",
    none: "Sin fecha propia",
    save: "Guardar",
    clear: "Quitar",
    saved: "Fecha de fin de prueba guardada",
  },
  mail: {
    first_month: {
      subject: "{{colaborador}} cumple su primer mes en {{empresa}}",
      body: 'Hola {{nombre}},\n\nEl {{fecha_hito}} {{colaborador}} {{apellido_colaborador}} cumple su primer mes en el equipo. Es un buen momento para una charla corta de feedback.\n\nMensaje sugerido:\n"{{colaborador}}, ya pasó tu primer mes con nosotros. Gracias por todo lo que aportaste. ¿Cómo te sentiste? ¿Hay algo que te gustaría que hagamos distinto para acompañarte mejor?"',
    },
    three_months: {
      subject: "{{colaborador}} cumple tres meses en {{empresa}}",
      body: 'Hola {{nombre}},\n\nEl {{fecha_hito}} {{colaborador}} {{apellido_colaborador}} cumple tres meses en el equipo. Te sugerimos repasar juntos cómo viene y qué objetivos tiene por delante.\n\nMensaje sugerido:\n"{{colaborador}}, ya son tres meses juntos. Me gustaría que charlemos sobre lo que viene bien, lo que podemos mejorar y tus próximos objetivos."',
    },
    work_anniversary: {
      subject: "Aniversario de {{colaborador}} en {{empresa}}",
      body: 'Hola {{nombre}},\n\nEl {{fecha_hito}} {{colaborador}} {{apellido_colaborador}} cumple {{anios}} año(s) en {{empresa}}.\n\nMensaje sugerido:\n"¡Feliz aniversario, {{colaborador}}! Gracias por tu compromiso durante este tiempo. Es un gusto trabajar con vos."',
    },
    birthday: {
      subject: "Cumpleaños de {{colaborador}}",
      body: 'Hola {{nombre}},\n\nEl {{fecha_hito}} es el cumpleaños de {{colaborador}} {{apellido_colaborador}}.\n\nMensaje sugerido:\n"¡Feliz cumpleaños, {{colaborador}}! Que tengas un gran día."',
    },
    probation_end: {
      subject: "Termina el período de prueba de {{colaborador}}",
      body: 'Hola {{nombre}},\n\nEl {{fecha_hito}} termina el período de prueba de {{colaborador}} {{apellido_colaborador}}. Si todavía no lo hiciste, es un buen momento para darle feedback y confirmar con RRHH cómo sigue.\n\nMensaje sugerido:\n"{{colaborador}}, se cumple tu período de prueba. Quiero contarte cómo vemos tu trabajo y escuchar cómo te sentiste en estos meses."',
    },
    onboarding_check_in: {
      subject: "Una conversación con {{colaborador}} esta semana",
      body: 'Hola {{nombre}},\n\nTe sugerimos una conversación 1 a 1 esta semana con {{colaborador}} {{apellido_colaborador}} para ver cómo va su incorporación. RR.HH. tiene el detalle si necesitás más contexto.\n\nMensaje sugerido:\n"{{colaborador}}, ¿tenés un rato esta semana para charlar sobre cómo te estás sintiendo en el equipo?"',
    },
  },
};
