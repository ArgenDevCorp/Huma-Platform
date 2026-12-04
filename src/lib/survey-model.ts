// Plantillas de encuestas (con preguntas) y encuestas lanzadas. Se guardan localmente.
// Las preguntas siguen prácticas habituales de RR.HH.: pulsos cortos (5–7 preguntas) con
// eNPS, clima por dimensiones en escala Likert de 5 puntos, capacitaciones con el nivel 1
// de Kirkpatrick (reacción y relevancia) más intención de aplicar, y eventos con feedback
// de organización y participación.

export type QuestionType = "escala" | "nps" | "texto" | "si-no";
/**
 * `dimension` agrupa preguntas para el análisis (Liderazgo, Reconocimiento, etc.).
 * En las de texto, `tone` indica qué se pregunta: lo que se valora o lo que se mejoraría.
 */
export type Question = {
  id: string;
  text: string;
  type: QuestionType;
  dimension?: string;
  tone?: "valora" | "mejora";
};
export type SurveyTemplate = {
  id: string;
  name: string;
  desc: string;
  questions: Question[];
  custom?: boolean;
};
export type SurveyCategory = { id: string; label: string; templates: SurveyTemplate[] };
export type LaunchedSurvey = {
  id: string;
  templateId: string;
  name: string;
  categoryId: string;
  area: string;
  recipients: number;
  launchedAt: string; // ISO
  closesAt: string; // ISO (fecha)
  /** Preguntas tal como se enviaron (si después se edita la plantilla, el resultado no cambia). */
  questions?: Question[];
};

export const QUESTION_TYPES: Record<QuestionType, string> = {
  escala: "Escala 1 a 5",
  nps: "Escala 0 a 10 (recomendación)",
  texto: "Respuesta libre",
  "si-no": "Sí / No",
};

type Item = [text: string, type: QuestionType, dimension?: string, tone?: "valora" | "mejora"];
const q = (prefix: string, items: Item[]): Question[] =>
  items.map(([text, type, dimension, tone], i) => ({
    id: `${prefix}-${i + 1}`,
    text,
    type,
    ...(dimension ? { dimension } : {}),
    ...(tone ? { tone } : {}),
  }));

const ENPS =
  "En una escala de 0 a 10, ¿qué tan probable es que recomiendes la empresa como lugar para trabajar?";

export const DEFAULT_CATEGORIES: SurveyCategory[] = [
  {
    id: "pulse",
    label: "Encuestas de Pulso",
    templates: [
      {
        id: "pulse-semanal",
        name: "Check-in semanal",
        desc: "2 minutos · cómo viene la semana",
        questions: q("pulse-semanal", [
          ["¿Cómo te sentiste en el trabajo esta semana?", "escala", "Bienestar"],
          ["Mi carga de trabajo esta semana fue manejable.", "escala", "Carga de trabajo"],
          ["Tuve lo que necesitaba para hacer bien mi trabajo.", "escala", "Recursos"],
          ["Esta semana sentí que mi trabajo fue valorado.", "escala", "Reconocimiento"],
          ["¿Hay algo que te esté frenando o que podamos destrabar?", "texto", undefined, "mejora"],
        ]),
      },
      {
        id: "pulse-mensual",
        name: "Pulso mensual de compromiso",
        desc: "Compromiso, claridad y eNPS",
        questions: q("pulse-mensual", [
          ["Me siento motivado/a a dar lo mejor de mí cada día.", "escala", "Compromiso"],
          ["Tengo claro qué se espera de mí en mi rol.", "escala", "Claridad de rol"],
          ["Mi líder me da feedback que me ayuda a mejorar.", "escala", "Liderazgo"],
          ["Veo oportunidades reales de crecer en la empresa.", "escala", "Desarrollo"],
          ["Recibo reconocimiento cuando hago un buen trabajo.", "escala", "Reconocimiento"],
          [ENPS, "nps", "eNPS"],
          ["¿Qué es lo que más valorás de trabajar acá?", "texto", undefined, "valora"],
        ]),
      },
      {
        id: "pulse-bienestar",
        name: "Pulso de bienestar",
        desc: "Estrés, equilibrio y flexibilidad",
        questions: q("pulse-bienestar", [
          ["Mi nivel de estrés en el trabajo es manejable.", "escala", "Bienestar"],
          ["Puedo desconectarme del trabajo fuera de mi horario.", "escala", "Equilibrio"],
          ["Tengo flexibilidad para organizar mi jornada.", "escala", "Flexibilidad"],
          [
            "Me siento seguro/a para decir cómo estoy sin consecuencias.",
            "escala",
            "Seguridad psicológica",
          ],
          ["¿Qué te ayudaría a sentirte mejor en el trabajo?", "texto", undefined, "mejora"],
        ]),
      },
      {
        id: "pulse-trimestral",
        name: "Pulso trimestral",
        desc: "Seguimiento de clima entre encuestas anuales",
        questions: q("pulse-trimestral", [
          ["Estoy satisfecho/a con mi trabajo este trimestre.", "escala", "Satisfacción"],
          ["Mi carga de trabajo fue razonable este trimestre.", "escala", "Carga de trabajo"],
          ["La comunicación de la empresa fue clara y a tiempo.", "escala", "Comunicación"],
          ["Mi equipo colabora bien entre sí.", "escala", "Colaboración"],
          [ENPS, "nps", "eNPS"],
          [
            "Si pudieras cambiar una cosa para el próximo trimestre, ¿cuál sería?",
            "texto",
            undefined,
            "mejora",
          ],
        ]),
      },
    ],
  },
  {
    id: "clima",
    label: "Encuestas de Clima",
    templates: [
      {
        id: "clima-anual",
        name: "Clima laboral anual",
        desc: "Diagnóstico completo por dimensiones",
        questions: q("clima-anual", [
          ["Mi líder comunica con claridad los objetivos del equipo.", "escala", "Liderazgo"],
          ["Confío en las decisiones de la dirección de la empresa.", "escala", "Liderazgo"],
          ["Me entero a tiempo de lo que pasa en la empresa.", "escala", "Comunicación"],
          ["Puedo dar mi opinión y siento que se tiene en cuenta.", "escala", "Comunicación"],
          ["Recibo reconocimiento cuando hago un buen trabajo.", "escala", "Reconocimiento"],
          ["Siento que mi remuneración es justa para mi rol.", "escala", "Compensación"],
          ["Tengo oportunidades de aprender y crecer.", "escala", "Desarrollo"],
          ["Tengo las herramientas y recursos que necesito.", "escala", "Condiciones de trabajo"],
          ["Puedo equilibrar mi vida personal y laboral.", "escala", "Equilibrio"],
          ["En mi equipo nos ayudamos y colaboramos.", "escala", "Colaboración"],
          ["Me siento orgulloso/a de trabajar en esta empresa.", "escala", "Compromiso"],
          ["Me veo trabajando acá dentro de dos años.", "escala", "Compromiso"],
          [ENPS, "nps", "eNPS"],
          ["¿Qué es lo que más valorás de trabajar acá?", "texto", undefined, "valora"],
          ["¿Qué es lo primero que cambiarías?", "texto", undefined, "mejora"],
        ]),
      },
      {
        id: "clima-lider",
        name: "Liderazgo y comunicación",
        desc: "Evaluación de líderes directos",
        questions: q("clima-lider", [
          ["Mi líder comunica con claridad los objetivos.", "escala", "Liderazgo"],
          ["Mi líder me da feedback de forma regular.", "escala", "Liderazgo"],
          [
            "Puedo plantearle problemas a mi líder con confianza.",
            "escala",
            "Seguridad psicológica",
          ],
          ["Mi líder reconoce mis logros.", "escala", "Reconocimiento"],
          ["Mi líder se interesa por mi desarrollo.", "escala", "Desarrollo"],
          ["¿Qué debería empezar o dejar de hacer tu líder?", "texto", undefined, "mejora"],
        ]),
      },
      {
        id: "clima-cultura",
        name: "Cultura y valores",
        desc: "Alineamiento con la cultura",
        questions: q("clima-cultura", [
          ["Conozco los valores de la empresa.", "escala", "Cultura"],
          ["Veo esos valores reflejados en las decisiones del día a día.", "escala", "Cultura"],
          ["Me siento parte de la empresa.", "escala", "Pertenencia"],
          ["Las personas son tratadas con respeto, sin importar su rol.", "escala", "Inclusión"],
          ["¿Qué valor creés que hoy falta reforzar?", "texto", undefined, "mejora"],
        ]),
      },
      {
        id: "clima-inclusion",
        name: "Diversidad e inclusión",
        desc: "Equidad y pertenencia",
        questions: q("clima-inclusion", [
          ["Puedo ser yo mismo/a en el trabajo.", "escala", "Inclusión"],
          ["Las oportunidades de crecimiento son iguales para todos.", "escala", "Equidad"],
          [
            "Si viera una situación de discriminación, sabría cómo reportarla.",
            "escala",
            "Seguridad psicológica",
          ],
          ["Siento que pertenezco a mi equipo.", "escala", "Pertenencia"],
          [
            "¿Qué podríamos hacer para que todos se sientan incluidos?",
            "texto",
            undefined,
            "mejora",
          ],
        ]),
      },
    ],
  },
  {
    id: "capacitacion",
    label: "Encuestas de Capacitaciones",
    templates: [
      {
        id: "cap-interna",
        name: "Capacitación interna",
        desc: "Reacción y aplicación · al terminar el curso",
        questions: q("cap-interna", [
          ["El contenido es relevante para mi trabajo.", "escala", "Relevancia"],
          ["La persona que capacitó explicó con claridad.", "escala", "Facilitador"],
          ["El ritmo y la duración fueron adecuados.", "escala", "Ritmo"],
          ["Los ejemplos y ejercicios me ayudaron a entender.", "escala", "Materiales"],
          ["Me siento capaz de aplicar lo aprendido.", "escala", "Aplicación"],
          [
            "En una escala de 0 a 10, ¿qué tan probable es que recomiendes esta capacitación?",
            "nps",
            "Recomendación",
          ],
          [
            "¿Qué vas a empezar a hacer distinto a partir de este curso?",
            "texto",
            undefined,
            "valora",
          ],
          ["¿Qué harías para que sea más útil?", "texto", undefined, "mejora"],
        ]),
      },
      {
        id: "cap-externa",
        name: "Curso externo / proveedor",
        desc: "Evaluación de proveedores de formación",
        questions: q("cap-externa", [
          ["El curso cumplió con lo que prometía.", "escala", "Relevancia"],
          ["El nivel del contenido fue el adecuado para mí.", "escala", "Ritmo"],
          ["La plataforma o el lugar funcionaron bien.", "escala", "Materiales"],
          [
            "En una escala de 0 a 10, ¿qué tan probable es que recomiendes este curso?",
            "nps",
            "Recomendación",
          ],
          ["¿Volverías a tomar un curso con este proveedor?", "si-no", "Recompra"],
          ["Comentarios para el proveedor", "texto", undefined, "mejora"],
        ]),
      },
      {
        id: "cap-induccion",
        name: "Inducción de ingresantes",
        desc: "Para personas con 30 días en la empresa",
        questions: q("cap-induccion", [
          ["Antes de mi primer día recibí la información que necesitaba.", "escala", "Preboarding"],
          ["Tuve mis accesos y herramientas listos desde el primer día.", "escala", "Recursos"],
          ["Entiendo cómo mi rol aporta a los objetivos del equipo.", "escala", "Claridad de rol"],
          ["Me sentí bienvenido/a por mi equipo.", "escala", "Pertenencia"],
          ["Mi líder me acompañó en las primeras semanas.", "escala", "Liderazgo"],
          ["¿Qué te hubiera gustado saber antes de empezar?", "texto", undefined, "mejora"],
        ]),
      },
      {
        id: "cap-seguimiento",
        name: "Seguimiento a 90 días",
        desc: "¿Se aplicó lo aprendido? · nivel 3",
        questions: q("cap-seguimiento", [
          ["Pude aplicar lo aprendido en mi trabajo.", "escala", "Aplicación"],
          ["Mi líder me dio espacio para ponerlo en práctica.", "escala", "Liderazgo"],
          ["Lo aprendido mejoró mis resultados.", "escala", "Impacto"],
          ["¿Qué te impidió aplicarlo más?", "texto", undefined, "mejora"],
        ]),
      },
    ],
  },
  {
    id: "eventos",
    label: "Encuestas de Eventos",
    templates: [
      {
        id: "ev-fin",
        name: "Fiesta de fin de año",
        desc: "Enviar dentro de las 24 h",
        questions: q("ev-fin", [
          ["¿Cómo calificarías la fiesta en general?", "escala", "Experiencia general"],
          ["El lugar y la organización estuvieron a la altura.", "escala", "Organización"],
          ["La comida y la bebida estuvieron bien.", "escala", "Catering"],
          ["La fecha y el horario me resultaron cómodos.", "escala", "Fecha y horario"],
          ["Me sentí incluido/a y pude compartir con otras áreas.", "escala", "Integración"],
          ["¿Volverías a participar el año próximo?", "si-no", "Volvería"],
          ["¿Qué fue lo mejor de la noche?", "texto", undefined, "valora"],
          ["¿Qué cambiarías para el próximo?", "texto", undefined, "mejora"],
        ]),
      },
      {
        id: "ev-offsite",
        name: "Offsite / jornada de equipo",
        desc: "Planificación, talleres e integración",
        questions: q("ev-offsite", [
          ["La jornada tuvo objetivos claros.", "escala", "Objetivos"],
          ["Las actividades fueron útiles para el equipo.", "escala", "Contenido"],
          ["Salimos con acuerdos y próximos pasos concretos.", "escala", "Resultados"],
          ["La logística (traslado, lugar, comida) funcionó bien.", "escala", "Organización"],
          [
            "Me sentí más conectado/a con mi equipo después de la jornada.",
            "escala",
            "Integración",
          ],
          ["¿Qué fue lo más valioso de la jornada?", "texto", undefined, "valora"],
          ["¿Qué harías distinto en la próxima?", "texto", undefined, "mejora"],
        ]),
      },
      {
        id: "ev-after",
        name: "After office",
        desc: "Encuentros informales mensuales",
        questions: q("ev-after", [
          ["¿Disfrutaste el encuentro?", "escala", "Experiencia general"],
          ["El lugar fue cómodo y accesible.", "escala", "Organización"],
          ["El día y el horario me quedaron bien.", "escala", "Fecha y horario"],
          ["¿Vendrías al próximo?", "si-no", "Volvería"],
          ["Ideas para el próximo encuentro", "texto", undefined, "mejora"],
        ]),
      },
      {
        id: "ev-aniv",
        name: "Aniversario de la empresa",
        desc: "Celebración anual",
        questions: q("ev-aniv", [
          ["¿Cómo calificarías la celebración?", "escala", "Experiencia general"],
          ["Me sentí parte de la celebración.", "escala", "Integración"],
          ["Los mensajes de la dirección fueron inspiradores.", "escala", "Comunicación"],
          ["Un mensaje para la empresa en su aniversario", "texto", undefined, "valora"],
        ]),
      },
    ],
  },
];

// v2: plantillas nuevas con dimensiones; las guardadas con el formato anterior se descartan.
const TEMPLATES_KEY = "huma-survey-templates-v2";
const LAUNCHED_KEY = "huma-surveys-launched";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* almacenamiento no disponible */
  }
}

export const readCategories = () => read(TEMPLATES_KEY, DEFAULT_CATEGORIES);
export const writeCategories = (c: SurveyCategory[]) => write(TEMPLATES_KEY, c);
export const readLaunched = () => read<LaunchedSurvey[]>(LAUNCHED_KEY, []);
export const writeLaunched = (l: LaunchedSurvey[]) => write(LAUNCHED_KEY, l);

/** Busca una plantilla por id en las categorías dadas (o en las predeterminadas). */
export function findTemplate(id: string, cats: SurveyCategory[] = DEFAULT_CATEGORIES) {
  for (const c of cats) {
    const t = c.templates.find((x) => x.id === id);
    if (t) return { category: c, template: t };
  }
  return undefined;
}

/** Reemplaza (o agrega) una plantilla dentro de su categoría. */
export function upsertTemplate(
  cats: SurveyCategory[],
  categoryId: string,
  t: SurveyTemplate,
): SurveyCategory[] {
  return cats.map((c) => {
    const without = c.templates.filter((x) => x.id !== t.id);
    if (c.id !== categoryId) return { ...c, templates: without };
    const exists = c.templates.some((x) => x.id === t.id);
    return {
      ...c,
      templates: exists ? c.templates.map((x) => (x.id === t.id ? t : x)) : [...c.templates, t],
    };
  });
}
