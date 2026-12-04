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
};
