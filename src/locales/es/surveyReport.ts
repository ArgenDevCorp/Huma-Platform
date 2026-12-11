export default {
  answers: {
    unfavorable: "Desfavorable",
    neutral: "Neutral",
    favorable: "Favorable",
    unfavorableRange: "Desfavorable (1–2)",
    neutralRange: "Neutral (3)",
    favorableRange: "Favorable (4–5)",
  },
  printHint: 'Elegí "Guardar como PDF" en la ventana de impresión.',
  csvFileSuffix: "respuestas",
  csvDownloaded: "Respuestas descargadas en CSV",
  header: {
    eyebrow: "Resumen inteligente",
    eyebrowAuto: "Resumen automático",
    subtitle: "{area} · cerró el {date} · {count} preguntas",
    downloadCsv: "Respuestas CSV",
    downloadPdf: "Descargar PDF",
    overallFavorability: "Favorabilidad general",
    vsPrevious: "{delta} pp vs. {name}",
    scoreExplanation:
      "Porcentaje de respuestas 4 o 5 en las preguntas de escala. 75% o más es sólido; menos de 60%, prioritario.",
  },
  insightsSection: {
    title: "Lo que dicen los datos",
    hint: "Calculado a partir de {count} respuestas.",
  },
  byDimension: {
    title: "Resultado por dimensión",
    hint: "Favorabilidad de cada tema, de mayor a menor.",
  },
  npsSection: {
    enpsTitle: "eNPS · recomendación como empleador",
    npsTitle: "NPS · recomendación del curso",
    hint: "Promotores (9–10) menos detractores (0–6).",
    detractors: "Detractores",
    passives: "Pasivos",
    promoters: "Promotores",
    breakdown: "{detractors}% detractores · {passives}% pasivos · {promoters}% promotores",
  },
  yesNo: { answeredYes: "respondió que sí" },
  tenureSection: {
    title: "Según antigüedad",
    hint: "Grupos con menos de {min} respuestas no se muestran.",
  },
  byQuestion: {
    title: "Resultado por pregunta",
    hint: "Distribución de respuestas en cada afirmación.",
    mean: "· prom. {mean}",
  },
  heatmap: {
    title: "Mapa por área",
    hint: "Favorabilidad por área y dimensión. Lima: fortaleza (75%+) · celeste: atención (60–74%) · rosa: foco (<60%). Áreas con menos de {min} respuestas no se muestran para cuidar el anonimato.",
    area: "Área",
    participation: "Particip.",
    overall: "General",
  },
  trend: {
    title: "Evolución",
    hint: "Ediciones anteriores de la misma encuesta.",
    favorability: "Favorabilidad",
    participation: "Participación",
  },
  commentsSection: {
    title: "Qué dijeron",
    hint: "Los temas más repetidos en las respuestas abiertas.",
    count: "{count} comentarios",
  },
  planSection: {
    title: "Plan de acción sugerido",
    hint: "Basado en las dimensiones y áreas con menor favorabilidad.",
    closingTag: "Cierre del ciclo",
  },
  demoFootnote:
    "Respuestas de demostración generadas a partir de la nómina · los resultados se calculan con esas respuestas.",
  tenure: {
    underOneYear: "Menos de 1 año",
    oneToThreeYears: "1 a 3 años",
    overThreeYears: "Más de 3 años",
  },
  status: {
    solid: "Sólido",
    watch: "A atender",
    priority: "Prioritario",
  },
  kpis: {
    participation: "Participación",
    participationHint: "{responses} de {invited} personas",
    favorability: "Favorabilidad",
    favorabilityHint: "{neutral}% neutral · {unfavorable}% desfavorable",
    enps: "eNPS",
    courseNps: "NPS del curso",
    npsHint: "{promoters}% promotores · {detractors}% detractores",
    intentToApply: "Intención de aplicar",
    intentToApplyHint: "Se sienten capaces de aplicarlo",
    wouldJoinAgain: "Volverían a participar",
    wouldTakeAgain: "Volverían a tomarlo",
    responsesHint: "{count} respuestas",
    average: "Promedio",
    averageHint: "sobre 5 puntos",
  },
  insights: {
    strength: "La fortaleza es {name}: {fav}% de respuestas favorables.",
    concern: "Lo que más preocupa es {name}: {fav}% favorable y {unf}% desfavorable.",
    lowestStatement: "La afirmación con menor acuerdo es «{text}» ({fav}% favorable).",
    lowArea:
      "{name} ({responses} respuestas) está {gap} pp por debajo del promedio ({fav}% vs. {overall}%){detail}.",
    lowAreaDetail: ", sobre todo en {dim} ({value}%)",
    npsRead: {
      veryGood: "muy bueno",
      positive: "positivo",
      neutral: "neutro",
      negative: "negativo",
    },
    enpsSubject: "El eNPS",
    npsSubject: "El NPS del curso",
    nps: "{subject} es {score} ({read}): {promoters}% promotores y {detractors}% detractores.",
    tenureGap: "Quienes tienen {high} responden {gap} pp más favorable que quienes tienen {low}.",
    lowParticipation:
      "La participación fue {participation}%, pero en {area} quedó en {areaParticipation}%: conviene reforzar la difusión ahí.",
    comparison: "Frente a «{name}», la favorabilidad {change}{up}{down}.",
    rose: "subió {delta} pp",
    fell: "bajó {delta} pp",
    unchanged: "se mantuvo",
    dimImproved: "; {name} mejoró {delta} pp",
    dimDropped: " y {name} cayó {delta} pp",
  },
  plan: {
    focus: "{name} · {fav}% favorable",
    fallbackAction: "Profundizar en entrevistas qué está detrás del resultado en {name}.",
    areaAction:
      "Revisar los resultados con el líder de {area} y acordar 1 o 2 acciones sobre {dim} con seguimiento en 60 días.",
    closing:
      "Compartir estos resultados con todas las personas que respondieron dentro de las próximas 2 semanas, junto con los compromisos asumidos.",
  },
  actions: {
    recognition:
      "Instalar un ritual de reconocimiento: un espacio quincenal para destacar logros y un canal abierto de agradecimientos entre pares.",
    compensation:
      "Revisar la competitividad salarial con datos de mercado y comunicar con claridad cómo se definen los ajustes.",
    communication:
      "Publicar un resumen mensual de novedades y sumar un encuentro abierto con la dirección cada trimestre.",
    leadership:
      "Asegurar 1:1 quincenales entre líderes y equipos, y ofrecer a los líderes una capacitación en feedback.",
    development:
      "Definir planes de desarrollo individuales y hacer visibles los caminos de carrera de cada área.",
    balance:
      "Acordar reglas de desconexión (sin mensajes fuera de horario) y revisar picos de trabajo en los cierres.",
    wellbeing:
      "Relevar las fuentes de estrés con los líderes y sumar acciones concretas de bienestar.",
    workload: "Revisar prioridades y capacidad con cada líder para equilibrar la carga del equipo.",
    resources:
      "Hacer un relevamiento de herramientas y accesos pendientes y resolverlos con fecha comprometida.",
    workingConditions:
      "Relevar las necesidades de equipamiento y espacio, y armar un plan de renovación.",
    collaboration: "Generar instancias de trabajo entre áreas con objetivos compartidos.",
    engagement:
      "Conectar el trabajo de cada equipo con el propósito y los objetivos de la empresa en cada reunión general.",
    roleClarity: "Revisar con cada persona las prioridades y expectativas de su rol, por escrito.",
    psychologicalSafety:
      "Formar a los líderes para generar espacios donde se puedan plantear problemas sin temor.",
    flexibility:
      "Revisar la política de flexibilidad horaria y de trabajo remoto según las necesidades de cada área.",
    culture:
      "Bajar los valores a comportamientos concretos y reconocer cuando se ven en el día a día.",
    belonging: "Reforzar los rituales de equipo y la integración de quienes trabajan remoto.",
    inclusion: "Armar un plan de diversidad con metas claras y formación en sesgos inconscientes.",
    equity: "Hacer transparentes los criterios de promoción y de asignación de oportunidades.",
    satisfaction:
      "Profundizar en entrevistas qué tareas generan menos satisfacción y cómo rediseñarlas.",
    relevance: "Ajustar el contenido a casos reales de cada área antes de la próxima edición.",
    facilitator: "Dar a quienes capacitan una guía de facilitación y feedback de esta edición.",
    pace: "Dividir el curso en encuentros más cortos y sumar tiempo de práctica.",
    materials: "Compartir el material y ejercicios para consultar después del curso.",
    application:
      "Acordar con cada líder una tarea concreta para aplicar lo aprendido en los 30 días siguientes.",
    impact: "Medir con los líderes el cambio en indicadores concretos a los 90 días.",
    preboarding:
      "Enviar el link de pre-boarding con la agenda de la primera semana antes del ingreso.",
    overallExperience:
      "Mantener el formato y revisar los puntos con menor puntaje para la próxima edición.",
    organization:
      "Elegir un lugar con mejor capacidad y accesibilidad, y comunicar la logística con anticipación.",
    catering:
      "Pedir preferencias alimentarias en la inscripción y asegurar opciones vegetarianas y sin TACC.",
    dateAndTime:
      "Consultar la fecha con anticipación y considerar hacerlo dentro del horario laboral.",
    integration: "Sumar dinámicas para que personas de distintas áreas se mezclen.",
    goals: "Comunicar los objetivos de la jornada antes del encuentro.",
    content: "Diseñar actividades conectadas con los desafíos reales del equipo.",
    results: "Cerrar cada jornada con acuerdos, responsables y fechas, y revisarlos a los 30 días.",
  },
  csv: {
    response: "Respuesta",
    area: "Área",
    tenureMonths: "Antigüedad (meses)",
    yes: "Sí",
    no: "No",
  },
  // B5 (T4): survey screen backed by the database (docs/B5-DESIGN.md).
  screen: {
    loading: "Cargando…",
    loadFailed: "No se pudo cargar la información de encuestas.",
    retry: "Reintentar",
    templates: {
      humaBadge: "Plantilla HUMA",
      archivedTitle: "Plantillas archivadas",
      archivedEmpty: "No hay plantillas archivadas.",
      archivedOn: "archivada el {date}",
      restore: "Restaurar",
      restored: "Plantilla «{name}» restaurada",
      archivedChoiceTitle: "Tenés una versión archivada de «{name}»",
      archivedChoiceBody:
        "Podés restaurar la versión de tu empresa, con tus cambios, o usar la de HUMA. Si usás la de HUMA, reemplaza el nombre, la descripción y las preguntas de tu versión archivada.",
      archivedChoiceMine: "Restaurar la mía",
      archivedChoiceHuma: "Usar la de HUMA",
      usedHuma: "Ahora «{name}» tiene la versión de HUMA",
      customBadge: "De la empresa",
      copyBadge: "Copia editada",
      empty: "No hay plantillas en esta categoría.",
      archive: "Archivar",
      archived: "Plantilla archivada",
      archiveConfirmTitle: "¿Archivar «{name}»?",
      archiveConfirmBody:
        "Deja de aparecer en la lista. Las campañas ya lanzadas con esta plantilla no cambian.",
      saved: "Plantilla guardada",
      created: "Plantilla «{name}» creada",
      dimension: "Dimensión",
      noDimension: "Sin dimensión",
      tooManyQuestions: "Una plantilla puede tener hasta {max} preguntas.",
      questionTooLong: "Cada pregunta puede tener hasta {max} caracteres, en una sola línea.",
      nameTooLong: "El nombre puede tener hasta {max} caracteres, en una sola línea.",
      descriptionTooLong: "La descripción puede tener hasta {max} caracteres.",
    },
    launch: {
      audience: "Destinatarios",
      audienceAll: "Toda la empresa",
      audienceDepartments: "Áreas",
      audienceLocations: "Sedes",
      audienceRecentHires: "Ingresos recientes",
      pickAtLeastOne: "Elegí al menos una opción.",
      noOptions: "No hay opciones cargadas. Se administran en Configuración.",
      recentHiresDays: "Ingresaron en los últimos (días)",
      opensAt: "Abre el (opcional)",
      opensAtHint: "Si lo dejás vacío, abre al lanzarla.",
      closesAt: "Cierra el",
      reminders: "Recordatorios a quien no respondió",
      reminderDays: "{days} días antes del cierre",
      reminderDays_one: "{count} día antes del cierre",
      reminderDays_other: "{count} días antes del cierre",
      noReminders: "Sin recordatorios",
      previewLoading: "Calculando destinatarios…",
      eligible: "Se van a invitar {count} personas por mail.",
      excludedNoEmail: "{count} personas quedan afuera por no tener mail laboral cargado.",
      tooSmall:
        "Hacen falta al menos {min} personas con mail laboral para lanzar una encuesta anónima.",
      similarAudience:
        "Hay otra campaña de la misma categoría en los últimos 90 días con una audiencia casi igual (menos de 5 personas de diferencia). Comparar las dos podría revelar respuestas de pocas personas.",
      slowSending:
        "Son más de 90 invitaciones: con el plan actual de envío de mails pueden tardar más de un día en salir todas.",
      invalidWindow: "La encuesta tiene que estar abierta más de una hora y como máximo 90 días.",
      launched: "Campaña lanzada: {count} invitaciones en cola de envío",
      launchedDescription:
        "Los mails salen en los próximos minutos. Se puede responder hasta el {date}.",
      submit: "Lanzar campaña",
      submitting: "Lanzando…",
      identityTitle: "Privacidad de las respuestas",
      identityAnonymous: "Anónima (recomendada)",
      identityAnonymousHint: "No se guarda quién respondió qué. Solo se ven resultados agrupados.",
      identityIdentified: "Identificada",
      identityIdentifiedHint:
        "Cada respuesta lleva los datos que elijas. Las personas lo ven claramente antes de responder.",
      identityFieldsLabel: "Datos que se adjuntan a cada respuesta",
      identityNoFields: "Elegí al menos un dato o dejala anónima.",
      identifiedNotice:
        "Encuesta identificada: cada respuesta va a llevar {fields}. Lo ven quienes tienen permiso de edición en Encuestas, recién cuando la campaña cierra.",
    },
    campaigns: {
      title: "Campañas",
      empty: "Todavía no se lanzó ninguna campaña.",
      emptyFiltered: "No hay campañas con los filtros seleccionados.",
      statusOpen: "Abierta",
      statusClosed: "Cerrada",
      statusCancelled: "Cancelada",
      scheduled: "Programada",
      lifecycleOnboarding: "Primer mes (continua)",
      lifecycleExit: "Salida (continua)",
      openSummary: "{invited} invitaciones · abre el {opens} · cierra el {closes}",
      lifecycleSummary: "{invited} invitaciones desde el {opens}",
      closedSummary: "{invited} invitaciones · cerró el {date}",
      responded: "{responded} de {invited} respondieron ({rate}%)",
      respondedFew: "Menos de {min} respuestas hasta ahora",
      noEmail: "{count} sin mail laboral",
      close: "Cerrar ahora",
      cancel: "Cancelar campaña",
      closed: "Campaña cerrada. Ya podés ver los resultados.",
      cancelled: "Campaña cancelada",
      closeConfirmTitle: "¿Cerrar «{name}»?",
      closeConfirmBody:
        "Nadie más va a poder responder y los links pendientes dejan de funcionar. Los resultados se calculan al cerrar.",
      cancelConfirmTitle: "¿Cancelar «{name}»?",
      cancelConfirmBody:
        "Se borran todas las respuestas y las invitaciones de esta campaña. No se puede deshacer y nunca va a tener resultados.",
      keep: "Volver",
      viewResults: "Ver resultados",
      hideResults: "Ocultar",
      period: "Trimestre",
      noPeriods: "Todavía no hay trimestres cerrados con resultados.",
    },
    report: {
      cut: "Ver por",
      cutNone: "Total",
      cutDepartment: "Área",
      cutLocation: "Sede",
      cutTenure: "Antigüedad",
      notClosed: "Los resultados se calculan cuando la campaña cierra, para cuidar el anonimato.",
      insufficient:
        "Hubo menos de {min} respuestas: los resultados no se muestran para cuidar el anonimato.",
      hiddenGroups:
        "{count} grupos con menos de {min} respuestas (o necesarios para no deducirlos) no se muestran.",
      suppressedQuestions: "{count} preguntas tuvieron menos de {min} respuestas y no se muestran.",
      subtitle: "{responses} respuestas · {count} preguntas",
      subtitleClosed: "{responses} respuestas · cerró el {date} · {count} preguntas",
      downloadCsv: "CSV agregado",
      csvDownloaded: "CSV agregado descargado",
      groupsTitle: "Resultado por grupo",
      groupsHint:
        "Favorabilidad por grupo y dimensión. Grupos con menos de {min} respuestas no se muestran.",
      group: "Grupo",
      commentsHint:
        "Comentarios de preguntas con {min} respuestas o más, sin datos de quién los escribió y en orden aleatorio.",
    },
    lifecycle: {
      title: "Encuestas automáticas del ciclo de vida",
      hint: "Se envían solas, sin lanzar una campaña. Cada una se prende o se apaga para toda la empresa.",
      onboarding: "Encuesta del primer mes",
      onboardingHint:
        "Invita a cada ingreso a los 30 días. Es anónima: resultados por trimestre cerrado, con un mínimo de 5 respuestas.",
      exit: "Encuesta de salida",
      exitHint:
        "Invita a cada persona cuando empieza su salida. Es anónima: resultados por trimestre cerrado, con un mínimo de 5 respuestas.",
      saved: "Preferencia guardada",
    },
    // DRAFT_LEGAL: pendiente de revisión legal (B5).
    identity: {
      fields: { name: "nombre", position: "puesto", team: "equipo" },
      badge: "Identificada",
      reportTitle: "Respuestas identificadas",
      reportHint:
        "Cada respuesta con los datos que la persona vio antes de responder: {fields}. Cada consulta queda registrada en la auditoría.",
      reportNotClosed: "Las respuestas identificadas se ven cuando la campaña cierra.",
      reportUnavailable:
        "Las encuestas identificadas están desactivadas hasta que se actualicen los textos legales.",
      reportEmpty: "Todavía no hay respuestas.",
      respondent: "Persona",
      noAnswer: "—",
      yes: "Sí",
      no: "No",
    },
    privacy: {
      title: "Privacidad de los resultados",
      minGroup: "Tamaño mínimo de grupo: {min} respuestas.",
      minGroupHint:
        "Los grupos con menos respuestas no se muestran por separado y se suman al total de la empresa. Cada campaña conserva el mínimo vigente cuando se lanzó.",
      identifiedOn: "Las encuestas identificadas están disponibles al lanzar una campaña.",
      pendingLegal:
        "El mínimo propuesto de 3 y las encuestas identificadas se activan cuando se actualicen los textos legales. Hasta entonces, todas las encuestas son anónimas con grupos de 5.",
    },
    identifiedReportNotice:
      "BORRADOR — pendiente de revisión legal. Encuesta identificada: cada respuesta lleva {fields}. Los resultados agrupados solo muestran grupos de {min} personas o más, un corte por vez.",
    anonymityNotice:
      "BORRADOR — pendiente de revisión legal. Las respuestas son anónimas: no se guarda quién respondió qué. La empresa solo ve resultados de grupos de {min} personas o más, un corte por vez y recién al cerrar la campaña, y los comentarios sin datos de quién los escribió.",
    errors: {
      forbidden: "No tenés permiso para hacer esto.",
      not_found: "No se encontró la encuesta.",
      invalid: "Revisá los datos de la encuesta.",
      audience_too_small:
        "No hay suficientes personas con mail laboral para lanzar la encuesta con el grupo mínimo vigente.",
      audience_changed: "La lista de destinatarios cambió mientras se lanzaba. Probá de nuevo.",
      campaign_not_open: "La campaña ya no está abierta.",
      lifecycle_already_open: "Ya hay una campaña continua abierta de ese tipo.",
      identified_unavailable:
        "Las encuestas identificadas están desactivadas hasta que se actualicen los textos legales.",
      link_secret_missing:
        "Falta configurar la firma de links en el servidor: no se puede lanzar hasta resolverlo.",
      rate_limited: "Demasiados intentos. Esperá un momento.",
      unauthenticated: "Tu sesión venció. Volvé a ingresar.",
      failed: "No se pudo completar la acción. Probá de nuevo.",
    },
  },
};
