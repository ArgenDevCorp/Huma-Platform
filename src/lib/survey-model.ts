// Plantillas de encuestas (con preguntas) y encuestas lanzadas. Se guardan localmente.

export type QuestionType = "escala" | "texto" | "si-no";
export type Question = { id: string; text: string; type: QuestionType };
export type SurveyTemplate = { id: string; name: string; desc: string; questions: Question[]; custom?: boolean };
export type SurveyCategory = { id: string; label: string; templates: SurveyTemplate[] };
export type LaunchedSurvey = {
  id: string;
  templateId: string;
  name: string;
  categoryId: string;
  area: string;
  recipients: number;
  launchedAt: string; // ISO
  closesAt: string;   // ISO (fecha)
};

export const QUESTION_TYPES: Record<QuestionType, string> = {
  escala: "Escala 1 a 5",
  texto: "Respuesta libre",
  "si-no": "Sí / No",
};

const q = (prefix: string, items: [string, QuestionType][]): Question[] =>
  items.map(([text, type], i) => ({ id: `${prefix}-${i + 1}`, text, type }));

const PULSE = (id: string) => q(id, [
  ["¿Qué tan satisfecho/a estás con tu trabajo en este período?", "escala"],
  ["¿Sentís que tu carga de trabajo es manejable?", "escala"],
  ["¿Recibiste feedback útil de tu líder?", "escala"],
  ["¿Recomendarías la empresa como lugar para trabajar?", "escala"],
  ["¿Qué cambiarías para el próximo período?", "texto"],
]);

export const DEFAULT_CATEGORIES: SurveyCategory[] = [
  {
    id: "pulse", label: "Encuestas de Pulso",
    templates: [
      { id: "pulse-q1", name: "Q1", desc: "Pulso trimestral · Enero–Marzo", questions: PULSE("pulse-q1") },
      { id: "pulse-q2", name: "Q2", desc: "Pulso trimestral · Abril–Junio", questions: PULSE("pulse-q2") },
      { id: "pulse-q3", name: "Q3", desc: "Pulso trimestral · Julio–Septiembre", questions: PULSE("pulse-q3") },
      { id: "pulse-anual", name: "Anual", desc: "Cierre de año · resumen completo", questions: q("pulse-anual", [
        ["¿Cómo calificarías tu año en la empresa?", "escala"],
        ["¿Pudiste crecer profesionalmente este año?", "escala"],
        ["¿Te sentiste reconocido/a por tu trabajo?", "escala"],
        ["¿Seguís viéndote en la empresa el año próximo?", "si-no"],
        ["¿Qué fue lo mejor y lo peor del año?", "texto"],
      ]) },
    ],
  },
  {
    id: "clima", label: "Encuestas de Clima",
    templates: [
      { id: "clima-general", name: "Clima Laboral General", desc: "Diagnóstico integral del clima", questions: q("clima-general", [
        ["Me siento a gusto trabajando en mi equipo.", "escala"],
        ["La comunicación interna es clara y oportuna.", "escala"],
        ["Tengo las herramientas que necesito para hacer mi trabajo.", "escala"],
        ["Siento que mi opinión es tenida en cuenta.", "escala"],
        ["¿Qué mejorarías del clima de trabajo?", "texto"],
      ]) },
      { id: "clima-lider", name: "Liderazgo y Comunicación", desc: "Evaluación de mandos medios", questions: q("clima-lider", [
        ["Mi líder comunica con claridad los objetivos.", "escala"],
        ["Mi líder me da feedback de forma regular.", "escala"],
        ["Puedo plantearle problemas a mi líder con confianza.", "escala"],
        ["¿Qué debería empezar o dejar de hacer tu líder?", "texto"],
      ]) },
      { id: "clima-cultura", name: "Cultura Organizacional", desc: "Alineamiento con valores", questions: q("clima-cultura", [
        ["Conozco los valores de la empresa.", "escala"],
        ["Veo esos valores reflejados en el día a día.", "escala"],
        ["Me siento parte de la cultura de la empresa.", "escala"],
        ["¿Qué valor creés que hoy falta reforzar?", "texto"],
      ]) },
    ],
  },
  {
    id: "capacitacion", label: "Encuestas de Capacitaciones",
    templates: [
      { id: "cap-interna", name: "Capacitación Interna", desc: "Evaluación de trainings internos", questions: q("cap-interna", [
        ["El contenido fue útil para mi trabajo.", "escala"],
        ["La persona que capacitó explicó con claridad.", "escala"],
        ["La duración fue adecuada.", "escala"],
        ["¿Qué tema te gustaría profundizar?", "texto"],
      ]) },
      { id: "cap-externa", name: "Capacitación Externa", desc: "Feedback de proveedores externos", questions: q("cap-externa", [
        ["El proveedor cumplió con lo prometido.", "escala"],
        ["Recomendarías esta capacitación a otra persona.", "escala"],
        ["¿Volverías a tomar un curso con este proveedor?", "si-no"],
        ["Comentarios adicionales", "texto"],
      ]) },
      { id: "cap-programa", name: "Evaluación de Programa de Formación", desc: "Programa anual de desarrollo", questions: q("cap-programa", [
        ["El programa cubrió mis necesidades de desarrollo.", "escala"],
        ["Pude aplicar lo aprendido en mi trabajo.", "escala"],
        ["¿Qué agregarías al programa del año próximo?", "texto"],
      ]) },
    ],
  },
  {
    id: "eventos", label: "Encuestas de Eventos",
    templates: [
      { id: "ev-fin", name: "Evento de Fin de Año", desc: "Feedback post-fiesta", questions: q("ev-fin", [
        ["¿Cómo calificarías el evento en general?", "escala"],
        ["El lugar y la organización fueron adecuados.", "escala"],
        ["¿Volverías a participar el año próximo?", "si-no"],
        ["¿Qué te gustaría que haya en el próximo evento?", "texto"],
      ]) },
      { id: "ev-mens", name: "Evento Mensual", desc: "After-office, meetup, etc.", questions: q("ev-mens", [
        ["¿Disfrutaste el encuentro?", "escala"],
        ["El horario fue conveniente.", "escala"],
        ["Ideas para el próximo encuentro", "texto"],
      ]) },
      { id: "ev-aniv", name: "Aniversario de la Empresa", desc: "Celebración anual", questions: q("ev-aniv", [
        ["¿Cómo calificarías la celebración?", "escala"],
        ["Te sentiste parte de la celebración.", "escala"],
        ["Un mensaje para la empresa en su aniversario", "texto"],
      ]) },
    ],
  },
];

const TEMPLATES_KEY = "huma-survey-templates";
const LAUNCHED_KEY = "huma-surveys-launched";

function read<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : fallback; } catch { return fallback; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* almacenamiento no disponible */ }
}

export const readCategories = () => read(TEMPLATES_KEY, DEFAULT_CATEGORIES);
export const writeCategories = (c: SurveyCategory[]) => write(TEMPLATES_KEY, c);
export const readLaunched = () => read<LaunchedSurvey[]>(LAUNCHED_KEY, []);
export const writeLaunched = (l: LaunchedSurvey[]) => write(LAUNCHED_KEY, l);

/** Reemplaza (o agrega) una plantilla dentro de su categoría. */
export function upsertTemplate(cats: SurveyCategory[], categoryId: string, t: SurveyTemplate): SurveyCategory[] {
  return cats.map((c) => {
    const without = c.templates.filter((x) => x.id !== t.id);
    if (c.id !== categoryId) return { ...c, templates: without };
    const exists = c.templates.some((x) => x.id === t.id);
    return { ...c, templates: exists ? c.templates.map((x) => (x.id === t.id ? t : x)) : [...c.templates, t] };
  });
}
