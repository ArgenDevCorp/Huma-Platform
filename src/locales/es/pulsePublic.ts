export default {
  meta: {
    title: "Check-in de onboarding · HUMA",
    description: "Check-in de onboarding de tu empresa.",
  },
  header: {
    greeting: "Hola, {name}",
    greetingNoName: "Hola",
    titleNewHire: "Check-in de tu {stage}",
    titleAbout: "Check-in sobre {name}: {stage}",
    expires: "Podés responder hasta el {date}",
  },
  stage: {
    first_week: "primera semana",
    first_month: "primer mes",
    third_month: "tercer mes",
  },
  // DRAFT_LEGAL: texto en revisión legal (decisión 1 de B20, Ley 25.326 art. 6).
  notice: {
    title: "Este check-in no es anónimo",
    newHire:
      "Tus respuestas las ven las personas de {company} con permiso para gestionar el onboarding (normalmente RR.HH.), para acompañarte. No se le mandan a tu líder ni a tu referente. Responder es voluntario. No escribas datos de salud ni de otras personas.",
    about:
      "Tus respuestas sobre {name} las ven las personas de {company} con permiso para gestionar el onboarding (normalmente RR.HH.). No se le mandan a {name}. Responder es voluntario. No escribas datos de salud.",
    companyFallback: "tu empresa",
    nameFallback: "la persona que ingresó",
    draft: "Texto en revisión legal.",
  },
  form: {
    textWarning: "No incluyas datos de salud ni de otras personas.",
  },
  done: {
    title: "¡Gracias por responder!",
    description: "Tus respuestas quedaron guardadas. Ya podés cerrar esta página.",
    help: "RR.HH. va a recibir tu pedido en los próximos minutos.",
  },
  responded: {
    title: "Ya respondiste este check-in",
    description: "Cada link se puede usar una sola vez. ¡Gracias!",
  },
  invalid: {
    title: "Este link no es válido",
    description:
      "El link del check-in no es válido o venció. Si creés que es un error, escribile a tu equipo de personas.",
  },
  rateLimited: {
    title: "Demasiados intentos",
    description: "Esperá unos minutos y volvé a intentar.",
  },
  error: {
    title: "No pudimos cargar el check-in",
    description: "Hubo un problema de conexión. Probá de nuevo en unos minutos.",
    retry: "Reintentar",
    retrying: "Reintentando…",
  },
};
