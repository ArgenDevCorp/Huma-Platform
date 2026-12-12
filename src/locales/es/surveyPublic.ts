export default {
  meta: {
    title: "Encuesta · HUMA",
    description: "Encuesta de tu empresa.",
  },
  error: {
    title: "No pudimos cargar la encuesta",
    description: "Hubo un problema de conexión. Probá de nuevo en unos minutos.",
    retry: "Reintentar",
    retrying: "Reintentando…",
  },
  invalid: {
    title: "Este link no es válido",
    description:
      "El link de la encuesta no es válido o venció. Si creés que es un error, pedile uno nuevo a tu equipo de personas.",
  },
  responded: {
    title: "Ya respondiste esta encuesta",
    description: "Cada link se puede usar una sola vez. ¡Gracias por participar!",
  },
  closed: {
    title: "La encuesta está cerrada",
    description: "El plazo para responder terminó. ¡Gracias igual!",
  },
  notOpen: {
    title: "La encuesta todavía no abrió",
    description: "Vas a poder responder desde el {date}",
    descriptionNoDate: "Vas a poder responder cuando abra. Volvé a este link más adelante.",
  },
  rateLimited: {
    title: "Demasiados intentos",
    description: "Esperá unos minutos y volvé a intentar.",
  },
  done: {
    title: "¡Gracias por responder!",
    description:
      "Tu respuesta quedó guardada sin ningún dato que te identifique. Ya podés cerrar esta página.",
    descriptionIdentified:
      "Tu respuesta quedó guardada con tu {fields}, como te avisamos antes de responder. Ya podés cerrar esta página.",
  },
  form: {
    closesAt: "Podés responder hasta el {date}",
    requiredHint: "Las preguntas marcadas con * son obligatorias.",
    required: "Obligatoria",
    general: "Preguntas generales",
    submit: "Enviar respuestas",
    submitting: "Enviando…",
    missing_one: "Falta responder {count} pregunta obligatoria.",
    missing_other: "Faltan responder {count} preguntas obligatorias.",
    invalidAnswers: "Algunas respuestas no son válidas. Revisalas y volvé a enviar.",
    submitError: "No pudimos enviar tus respuestas. Probá de nuevo.",
    yes: "Sí",
    no: "No",
    scaleLow: "Muy en desacuerdo",
    scaleHigh: "Muy de acuerdo",
    npsLow: "Nada probable",
    npsHigh: "Muy probable",
    textPlaceholder: "Escribí tu respuesta (opcional)",
    charCount: "{count} / {max}",
    textWarning: "No incluyas tu nombre ni datos que te identifiquen.",
    textWarningIdentified: "No escribas datos de salud ni de otras personas.",
  },
  // Aprobado por decisión del dueño (2026-12-11), sin revisión de abogado.
  anonymity: {
    title: "Tu respuesta es anónima",
    body: "No guardamos quién respondió qué: la respuesta se guarda sin tu nombre ni tu mail, solo con el día, tu área, tu sede y un rango de antigüedad. Tu empresa ve únicamente resultados agrupados de {min} personas o más, y los comentarios sin ningún dato tuyo. Tu empresa sí sabe a quién invitó y si ya respondiste, para no mandarte recordatorios.",
    limit:
      "HUMA no guarda el vínculo entre tu invitación y tu respuesta, pero no puede garantizar el anonimato frente a un análisis técnico forense de la base de datos.",
  },
  // Encuestas identificadas (flag de plataforma survey_privacy_v2): aviso antes de responder.
  identified: {
    title: "Esta encuesta NO es anónima",
    sharedLabel: "Con tu respuesta se comparte:",
    body: "{company} eligió una encuesta identificada: cada respuesta se guarda con tu {fields}. La ven las personas de {company} con permiso de edición en Encuestas, recién cuando la campaña cierra. Responder es voluntario.",
    note: "No escribas datos de salud ni de otras personas.",
  },
};
