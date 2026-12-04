// Survey templates (with questions) and launched surveys. Stored locally.
// Questions follow common HR practices: short pulses (5–7 questions) with
// eNPS, climate by dimension on a 5-point Likert scale, trainings with Kirkpatrick level 1
// (reaction and relevance) plus intent to apply, and events with feedback
// on organization and participation.

export type QuestionType = "escala" | "nps" | "texto" | "si-no";
/**
 * `dimension` groups questions for analysis (Leadership, Recognition, etc.).
 * For text questions, `tone` says what is being asked: what is valued or what would be improved.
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
  closesAt: string; // ISO (date)
  /** Questions as they were sent (if the template is edited later, the result does not change). */
  questions?: Question[];
};

/** i18n keys for each question type label (translate at render time). */
export const QUESTION_TYPE_LABEL_KEYS = {
  escala: "surveys.questionTypes.scale",
  nps: "surveys.questionTypes.nps",
  texto: "surveys.questionTypes.text",
  "si-no": "surveys.questionTypes.yesNo",
} as const satisfies Record<QuestionType, string>;

/**
 * i18n keys for the built-in category labels, by category id. The stored
 * `label` stays as a fallback for categories without a key.
 */
export const CATEGORY_LABEL_KEYS = {
  pulse: "surveys.categories.pulse",
  clima: "surveys.categories.climate",
  capacitacion: "surveys.categories.training",
  eventos: "surveys.categories.events",
} as const satisfies Record<string, string>;

/** Short i18n keys for the category type badges/filters, by category id. */
export const CATEGORY_TYPE_KEYS = {
  pulse: "surveys.types.pulse",
  clima: "surveys.types.climate",
  capacitacion: "surveys.types.training",
  eventos: "surveys.types.events",
} as const satisfies Record<string, string>;

const keyFor = <M extends Record<string, string>>(map: M, id: string): M[keyof M] | undefined =>
  Object.prototype.hasOwnProperty.call(map, id) ? map[id as keyof M] : undefined;

/** Translated label of a category (falls back to its stored label). */
export function categoryLabel(c: SurveyCategory, t: (key: string) => string): string {
  const key = keyFor(CATEGORY_LABEL_KEYS, c.id);
  return key ? t(key) : c.label;
}

/** Translated short type of a category id (falls back to the id). */
export function categoryTypeLabel(id: string, t: (key: string) => string): string {
  const key = keyFor(CATEGORY_TYPE_KEYS, id);
  return key ? t(key) : id;
}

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

// v2: new templates with dimensions; ones saved in the previous format are discarded.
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
    /* storage unavailable */
  }
}

export const readCategories = () => read(TEMPLATES_KEY, DEFAULT_CATEGORIES);
export const writeCategories = (c: SurveyCategory[]) => write(TEMPLATES_KEY, c);
export const readLaunched = () => read<LaunchedSurvey[]>(LAUNCHED_KEY, []);
export const writeLaunched = (l: LaunchedSurvey[]) => write(LAUNCHED_KEY, l);

/** Finds a template by id in the given categories (or in the default ones). */
export function findTemplate(id: string, cats: SurveyCategory[] = DEFAULT_CATEGORIES) {
  for (const c of cats) {
    const t = c.templates.find((x) => x.id === id);
    if (t) return { category: c, template: t };
  }
  return undefined;
}

/** Replaces (or adds) a template within its category. */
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
