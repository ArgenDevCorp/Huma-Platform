// Resultados de encuestas: respuestas por persona (de demostración, generadas con semilla fija
// a partir de la nómina real) y el análisis que se calcula SOLO a partir de esas respuestas.
// Así cada gráfico, insight y comentario corresponde a las preguntas de esa encuesta.
import { activeOn, type PayrollPerson } from "@/lib/payroll-model";
import {
  DEFAULT_CATEGORIES,
  findTemplate,
  type Question,
  type SurveyCategory,
} from "@/lib/survey-model";

export const ALL_AREAS = "Toda la empresa";
/** Mínimo de respuestas para mostrar un grupo (área o antigüedad) y cuidar el anonimato. */
export const MIN_GROUP = 5;

/** Cómo responde cada encuesta de demostración: corrimientos por dimensión, área más baja, ánimo general. */
export type SurveyProfile = {
  dims?: Record<string, number>;
  weakArea?: string;
  mood?: number;
  participation?: number;
};
export type SurveyRun = {
  id: string;
  name: string;
  templateId: string;
  categoryId: string;
  area: string;
  date: string;
  questions: Question[];
  /** Si se invitó a un grupo y no a toda el área (por ejemplo, quienes hicieron un curso). */
  invited?: number;
  audience?: "recent-hires";
  profile?: SurveyProfile;
};
export type Answer = number | boolean | string;
export type SurveyResponse = {
  id: string;
  area: string;
  tenureMonths: number;
  answers: Record<string, Answer>;
};

// ---------- Azar con semilla ----------
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (rand: () => number) =>
  Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand());
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);
const monthsBetween = (from: string, to: string) =>
  Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / (30.44 * 86400000)));

// ---------- Comentarios ----------
// Para lo que se valora se usa la dimensión mejor puntuada por esa persona; para lo que se
// mejoraría, la peor. Así el comentario coincide con sus propias respuestas.
const COMMENTS: Record<string, { valora: string[]; mejora: string[] }> = {
  Bienestar: {
    valora: [
      "Se respira buen ambiente y eso hace la diferencia.",
      "Me siento bien acá, se nota que importa cómo estamos.",
    ],
    mejora: [
      "Hay semanas muy intensas que terminan pasando factura.",
      "Estaría bueno tener algún espacio o beneficio de bienestar.",
    ],
  },
  "Carga de trabajo": {
    valora: ["Los tiempos son razonables y se respetan."],
    mejora: [
      "Hay más trabajo que personas; priorizar ayudaría mucho.",
      "Llegan pedidos urgentes a último momento todo el tiempo.",
    ],
  },
  Recursos: {
    valora: ["Tenemos buenas herramientas para trabajar."],
    mejora: [
      "Las herramientas que usamos están desactualizadas.",
      "Tardaron casi dos semanas en darme los accesos que necesitaba.",
    ],
  },
  Reconocimiento: {
    valora: [
      "Cuando algo sale bien, se celebra.",
      "Mi líder siempre destaca el trabajo del equipo.",
    ],
    mejora: [
      "Los logros pasan desapercibidos si no son de los proyectos grandes.",
      "Un simple 'gracias' más seguido haría la diferencia.",
      "Siento que solo se nota cuando algo sale mal.",
    ],
  },
  Compromiso: {
    valora: [
      "Creo en lo que hacemos y me motiva.",
      "Me siento orgulloso/a de contar dónde trabajo.",
    ],
    mejora: ["Me cuesta ver el propósito de algunas tareas."],
  },
  "Claridad de rol": {
    valora: ["Tengo claro qué se espera de mí."],
    mejora: ["Las prioridades cambian seguido y no siempre se explica por qué."],
  },
  Liderazgo: {
    valora: ["Mi líder está presente y me apoya.", "Tenemos 1:1 seguidos y son muy útiles."],
    mejora: [
      "Me gustaría tener 1:1 más seguido con mi líder.",
      "Falta feedback concreto sobre cómo mejorar.",
      "Las decisiones de arriba llegan sin contexto.",
    ],
  },
  Desarrollo: {
    valora: ["Aprendo algo nuevo todo el tiempo."],
    mejora: [
      "No tengo claro cómo es el plan de carrera en mi área.",
      "Me gustaría tener presupuesto para capacitarme.",
      "Siento que hace tiempo estoy estancado/a en el mismo rol.",
    ],
  },
  Equilibrio: {
    valora: ["Puedo organizar mi vida personal sin problema."],
    mejora: [
      "Siguen llegando mensajes fuera de horario.",
      "Cuesta desconectarse, sobre todo en los cierres de mes.",
    ],
  },
  Flexibilidad: {
    valora: [
      "La flexibilidad horaria es lo mejor que tenemos.",
      "Poder trabajar remoto algunos días me cambió la rutina.",
    ],
    mejora: ["Me gustaría más flexibilidad para elegir días remotos."],
  },
  "Seguridad psicológica": {
    valora: ["Puedo equivocarme y decirlo sin miedo."],
    mejora: ["No siempre es fácil decir que algo no funciona."],
  },
  Satisfacción: {
    valora: ["Disfruto mucho mi trabajo diario."],
    mejora: ["Algunas tareas repetitivas se podrían automatizar."],
  },
  Comunicación: {
    valora: ["Nos enteramos de las novedades a tiempo."],
    mejora: [
      "Muchas veces nos enteramos de las cosas por pasillo.",
      "Estaría bueno un resumen mensual de lo que pasa en la empresa.",
      "Falta comunicación entre áreas.",
    ],
  },
  Colaboración: {
    valora: [
      "El equipo es lo mejor: siempre hay alguien para ayudar.",
      "La buena onda con mis compañeros.",
    ],
    mejora: ["Entre áreas cuesta coordinar."],
  },
  Compensación: {
    valora: ["Los beneficios son buenos."],
    mejora: [
      "Los ajustes de sueldo quedan por detrás de la inflación.",
      "Faltan bandas salariales claras.",
      "Me gustaría entender cómo se definen los aumentos.",
    ],
  },
  "Condiciones de trabajo": {
    valora: ["La oficina es cómoda y tiene todo lo necesario."],
    mejora: [
      "La computadora que tengo ya no da más.",
      "Falta espacio para reuniones en la oficina.",
    ],
  },
  Cultura: {
    valora: ["Los valores no son solo un cartel, se viven."],
    mejora: ["Los valores se dicen pero no siempre se aplican en las decisiones."],
  },
  Pertenencia: {
    valora: ["Desde el primer día me sentí parte del equipo.", "Me recibieron súper bien."],
    mejora: ["Trabajando remoto, a veces me siento un poco afuera."],
  },
  Inclusión: {
    valora: ["Se respeta a todas las personas por igual."],
    mejora: ["Faltan más voces diversas en los puestos de liderazgo."],
  },
  Equidad: {
    valora: ["Las oportunidades son para todos."],
    mejora: ["No es claro cómo se eligen las personas para las promociones."],
  },
  Relevancia: {
    valora: ["El contenido aplica directo a mi día a día."],
    mejora: ["Parte del contenido no aplica a mi puesto."],
  },
  Facilitador: {
    valora: ["La persona que dio el curso explicó muy bien y con ejemplos reales."],
    mejora: ["Hubo temas que se explicaron muy rápido."],
  },
  Ritmo: {
    valora: ["La duración fue justa."],
    mejora: ["Fue muy largo; mejor dividirlo en dos encuentros.", "Faltó tiempo para practicar."],
  },
  Materiales: {
    valora: ["Los ejercicios prácticos ayudaron mucho."],
    mejora: ["Estaría bueno tener el material para consultar después."],
  },
  Aplicación: {
    valora: ["Ya tengo ideas concretas para aplicar esta semana."],
    mejora: ["Me faltan casos de mi área para practicar."],
  },
  Impacto: {
    valora: ["Noté mejoras en cómo doy feedback."],
    mejora: ["Todavía no vi un cambio en los resultados."],
  },
  Preboarding: {
    valora: ["Antes de empezar ya sabía cómo iba a ser mi primera semana."],
    mejora: ["Me hubiera gustado recibir información antes del primer día."],
  },
  "Experiencia general": {
    valora: [
      "La pasamos muy bien, se notó el esfuerzo de la organización.",
      "Muy buena energía en general.",
    ],
    mejora: ["Algo más corto y dinámico estaría mejor."],
  },
  Organización: {
    valora: ["Todo estuvo muy bien organizado."],
    mejora: ["El lugar quedó chico para tanta gente.", "Llegar fue complicado sin auto."],
  },
  Catering: {
    valora: ["La comida estuvo buenísima."],
    mejora: ["Faltaron opciones vegetarianas y sin TACC.", "La comida se terminó temprano."],
  },
  "Fecha y horario": {
    valora: ["El horario fue ideal."],
    mejora: [
      "Un viernes a la noche es difícil para quienes tienen hijos.",
      "Mejor hacerlo dentro del horario laboral.",
    ],
  },
  Integración: {
    valora: ["Pude conocer gente de otras áreas.", "Me sentí más cerca de mi equipo."],
    mejora: ["Cada área terminó con su grupo; faltó alguna dinámica para mezclarnos."],
  },
  Objetivos: {
    valora: ["Teníamos claro para qué estábamos ahí."],
    mejora: ["No quedó claro cuál era el objetivo de la jornada."],
  },
  Contenido: {
    valora: ["Los talleres fueron muy útiles."],
    mejora: ["Algunas actividades se sintieron de relleno."],
  },
  Resultados: {
    valora: ["Salimos con un plan concreto."],
    mejora: [
      "Hablamos mucho pero faltaron acuerdos concretos.",
      "Falta un seguimiento de lo que acordamos.",
    ],
  },
  General: {
    valora: ["La gente y el buen clima.", "La flexibilidad y la confianza."],
    mejora: ["Más espacios para dar feedback.", "Mejorar la comunicación entre áreas."],
  },
};
/** Preguntas abiertas cuyo contenido no depende de una dimensión. */
const QUESTION_COMMENTS: Record<string, string[]> = {
  "cap-interna-7": [
    "Voy a preparar los 1:1 con preguntas en vez de solo dar indicaciones.",
    "Empezar a dar feedback en el momento y no esperar a la evaluación.",
    "Usar el modelo SBI para dar feedback.",
    "Pedir feedback a mi equipo una vez por mes.",
  ],
  "ev-aniv-4": [
    "¡Feliz aniversario! Orgulloso/a de ser parte.",
    "Gracias por la confianza, por muchos años más.",
    "Que sigamos creciendo así, juntos.",
  ],
};

// ---------- Encuestas finalizadas de demostración ----------
const tpl = (id: string) => findTemplate(id)!;
const seed = (
  id: string,
  name: string,
  templateId: string,
  area: string,
  date: string,
  profile: SurveyProfile,
  extra: Partial<SurveyRun> = {},
): SurveyRun => {
  const { category, template } = tpl(templateId);
  return {
    id,
    name,
    templateId,
    categoryId: category.id,
    area,
    date,
    questions: template.questions,
    profile,
    ...extra,
  };
};

export const DEMO_RUNS: SurveyRun[] = [
  seed("r-clima-25", "Clima laboral 2025", "clima-anual", ALL_AREAS, "2025-06-20", {
    dims: {
      Reconocimiento: -0.65,
      Compensación: -0.75,
      Comunicación: -0.35,
      Equilibrio: -0.2,
      Colaboración: 0.4,
      Compromiso: 0.15,
    },
    weakArea: "Ventas",
    participation: 0.74,
  }),
  seed("r-clima-26", "Clima laboral 2026", "clima-anual", ALL_AREAS, "2026-06-19", {
    dims: {
      Reconocimiento: -0.5,
      Compensación: -0.65,
      Comunicación: -0.05,
      Equilibrio: -0.15,
      Colaboración: 0.45,
      Desarrollo: 0.1,
      Compromiso: 0.2,
    },
    weakArea: "Soporte",
    participation: 0.82,
  }),
  seed("r-pulso-08", "Pulso mensual · Agosto 2026", "pulse-mensual", ALL_AREAS, "2026-08-29", {
    dims: { Reconocimiento: -0.45, Desarrollo: -0.35, "Claridad de rol": 0.3 },
    mood: -0.05,
    participation: 0.71,
  }),
  seed("r-pulso-09", "Pulso mensual · Septiembre 2026", "pulse-mensual", ALL_AREAS, "2026-09-30", {
    dims: { Reconocimiento: -0.4, Desarrollo: -0.3, "Claridad de rol": 0.25 },
    mood: -0.15,
    weakArea: "Operaciones",
    participation: 0.68,
  }),
  seed("r-pulso-10", "Pulso mensual · Octubre 2026", "pulse-mensual", ALL_AREAS, "2026-10-27", {
    dims: { Reconocimiento: -0.2, Desarrollo: -0.3, "Claridad de rol": 0.3 },
    mood: 0.05,
    weakArea: "Operaciones",
    participation: 0.73,
  }),
  seed(
    "r-bienestar-ing",
    "Pulso de bienestar · Ingeniería",
    "pulse-bienestar",
    "Ingeniería",
    "2026-07-15",
    {
      dims: {
        Equilibrio: -0.6,
        Bienestar: -0.35,
        Flexibilidad: 0.55,
        "Seguridad psicológica": 0.2,
      },
      participation: 0.86,
    },
  ),
  seed(
    "r-cap-feedback",
    "Capacitación: Feedback efectivo para líderes",
    "cap-interna",
    ALL_AREAS,
    "2026-09-12",
    {
      dims: {
        Facilitador: 0.55,
        Relevancia: 0.35,
        Ritmo: -0.55,
        Materiales: 0.1,
        Aplicación: 0.05,
      },
      mood: 0.15,
      participation: 0.92,
    },
    { invited: 26 },
  ),
  seed(
    "r-induccion",
    "Inducción · ingresos jun–oct 2026",
    "cap-induccion",
    ALL_AREAS,
    "2026-10-15",
    {
      dims: { Recursos: -0.8, Preboarding: -0.2, Pertenencia: 0.5, Liderazgo: 0.15 },
      mood: 0.1,
      participation: 0.88,
    },
    { audience: "recent-hires" },
  ),
  seed("r-fin-25", "Fiesta de fin de año 2025", "ev-fin", ALL_AREAS, "2025-12-20", {
    dims: {
      Catering: -0.55,
      "Fecha y horario": -0.4,
      Integración: 0.3,
      "Experiencia general": 0.3,
    },
    mood: 0.2,
    participation: 0.69,
  }),
  seed("r-offsite-ventas", "Offsite Ventas 2026", "ev-offsite", "Ventas", "2026-08-22", {
    dims: { Resultados: -0.6, Objetivos: -0.15, Integración: 0.55, Organización: 0.2 },
    participation: 0.9,
  }),
];

// ---------- Generación de respuestas ----------
/** Personas invitadas: activas en la fecha de la encuesta, del área y del público indicado. */
export function invitedFor(run: SurveyRun, people: PayrollPerson[]): PayrollPerson[] {
  let pool = people.filter(
    (p) => activeOn(p, run.date) && (run.area === ALL_AREAS || p.dept === run.area),
  );
  if (run.audience === "recent-hires")
    pool = pool.filter((p) => monthsBetween(p.joined, run.date) <= 5);
  pool.sort((a, b) => a.id.localeCompare(b.id));
  if (run.invited && run.invited < pool.length) {
    const rand = rng(hash(`${run.id}-invited`));
    pool = pool
      .map((p) => ({ p, k: rand() }))
      .sort((a, b) => a.k - b.k)
      .slice(0, run.invited)
      .map((x) => x.p);
  }
  return pool;
}

export function generateResponses(
  run: SurveyRun,
  people: PayrollPerson[],
): { invited: PayrollPerson[]; responses: SurveyResponse[] } {
  const invited = invitedFor(run, people);
  const rand = rng(hash(run.id));
  const profile = run.profile ?? {};
  const areaOffset: Record<string, number> = {};
  const offsetOf = (area: string) =>
    (areaOffset[area] ??= area === profile.weakArea ? -0.45 : (rand() - 0.55) * 0.35);
  const responses: SurveyResponse[] = [];
  for (const p of invited) {
    const off = offsetOf(p.dept);
    // Las áreas más disconformes también participan un poco menos.
    const participation = clamp((profile.participation ?? 0.8) + off * 0.25, 0.3, 0.98);
    if (rand() > participation) continue;
    const tenureMonths = monthsBetween(p.joined, run.date);
    const tenureEffect = tenureMonths < 12 ? 0.12 : tenureMonths < 36 ? -0.05 : 0;
    const latent = 4 + (profile.mood ?? 0) + off + tenureEffect + gauss(rand) * 0.5;
    const answers: Record<string, Answer> = {};
    const byDim: Record<string, number[]> = {};
    for (const q of run.questions) {
      const shift = profile.dims?.[q.dimension ?? ""] ?? 0;
      if (q.type === "escala") {
        const v = clamp(Math.round(latent + shift + gauss(rand) * 0.6), 1, 5);
        answers[q.id] = v;
        (byDim[q.dimension ?? "General"] ??= []).push(v);
      } else if (q.type === "nps") {
        answers[q.id] = clamp(
          Math.round(((latent + shift - 1) / 4) * 10 + 0.6 + gauss(rand) * 1.1),
          0,
          10,
        );
      } else if (q.type === "si-no") {
        answers[q.id] = latent + shift + gauss(rand) * 0.5 > 3.1;
      }
    }
    // Comentarios abiertos: responde cerca de la mitad, según sus propias respuestas.
    const dims = Object.entries(byDim)
      .map(([d, vs]) => [d, vs.reduce((s, v) => s + v, 0) / vs.length] as const)
      .sort((a, b) => b[1] - a[1]);
    for (const q of run.questions.filter((x) => x.type === "texto")) {
      if (rand() > 0.5) continue;
      const fixed = QUESTION_COMMENTS[q.id];
      const dim = q.tone === "valora" ? dims[0]?.[0] : dims[dims.length - 1]?.[0];
      const bank =
        fixed ??
        COMMENTS[dim ?? "General"]?.[q.tone ?? "mejora"] ??
        COMMENTS.General[q.tone ?? "mejora"];
      answers[q.id] = bank[Math.floor(rand() * bank.length)];
    }
    responses.push({ id: `R-${responses.length + 1}`, area: p.dept, tenureMonths, answers });
  }
  return { invited, responses };
}

// ---------- Análisis ----------
export type Favorability = { fav: number; neu: number; unf: number; mean: number; n: number };
export type QuestionResult = Favorability & {
  id: string;
  text: string;
  dimension: string;
  dist: number[];
};
export type NpsResult = {
  id: string;
  label: string;
  score: number;
  promoters: number;
  passives: number;
  detractors: number;
  n: number;
};
export type GroupResult = {
  name: string;
  invited: number;
  responses: number;
  participation: number;
  fav: number | null;
  dims: Record<string, number | null>;
};
export type Kpi = { label: string; value: string; hint: string };
export type SurveyAnalysis = ReturnType<typeof analyzeSurvey>;

function favorability(values: number[]): Favorability {
  const n = values.length;
  const fav = values.filter((v) => v >= 4).length;
  const unf = values.filter((v) => v <= 2).length;
  return {
    fav: pct(fav, n),
    unf: pct(unf, n),
    neu: n ? 100 - pct(fav, n) - pct(unf, n) : 0,
    mean: n ? Math.round((values.reduce((s, v) => s + v, 0) / n) * 10) / 10 : 0,
    n,
  };
}

const ACTIONS: Record<string, string> = {
  Reconocimiento:
    "Instalar un ritual de reconocimiento: un espacio quincenal para destacar logros y un canal abierto de agradecimientos entre pares.",
  Compensación:
    "Revisar la competitividad salarial con datos de mercado y comunicar con claridad cómo se definen los ajustes.",
  Comunicación:
    "Publicar un resumen mensual de novedades y sumar un encuentro abierto con la dirección cada trimestre.",
  Liderazgo:
    "Asegurar 1:1 quincenales entre líderes y equipos, y ofrecer a los líderes una capacitación en feedback.",
  Desarrollo:
    "Definir planes de desarrollo individuales y hacer visibles los caminos de carrera de cada área.",
  Equilibrio:
    "Acordar reglas de desconexión (sin mensajes fuera de horario) y revisar picos de trabajo en los cierres.",
  Bienestar:
    "Relevar las fuentes de estrés con los líderes y sumar acciones concretas de bienestar.",
  "Carga de trabajo":
    "Revisar prioridades y capacidad con cada líder para equilibrar la carga del equipo.",
  Recursos:
    "Hacer un relevamiento de herramientas y accesos pendientes y resolverlos con fecha comprometida.",
  "Condiciones de trabajo":
    "Relevar las necesidades de equipamiento y espacio, y armar un plan de renovación.",
  Colaboración: "Generar instancias de trabajo entre áreas con objetivos compartidos.",
  Compromiso:
    "Conectar el trabajo de cada equipo con el propósito y los objetivos de la empresa en cada reunión general.",
  "Claridad de rol":
    "Revisar con cada persona las prioridades y expectativas de su rol, por escrito.",
  "Seguridad psicológica":
    "Formar a los líderes para generar espacios donde se puedan plantear problemas sin temor.",
  Flexibilidad:
    "Revisar la política de flexibilidad horaria y de trabajo remoto según las necesidades de cada área.",
  Cultura:
    "Bajar los valores a comportamientos concretos y reconocer cuando se ven en el día a día.",
  Pertenencia: "Reforzar los rituales de equipo y la integración de quienes trabajan remoto.",
  Inclusión: "Armar un plan de diversidad con metas claras y formación en sesgos inconscientes.",
  Equidad: "Hacer transparentes los criterios de promoción y de asignación de oportunidades.",
  Satisfacción:
    "Profundizar en entrevistas qué tareas generan menos satisfacción y cómo rediseñarlas.",
  Relevancia: "Ajustar el contenido a casos reales de cada área antes de la próxima edición.",
  Facilitador: "Dar a quienes capacitan una guía de facilitación y feedback de esta edición.",
  Ritmo: "Dividir el curso en encuentros más cortos y sumar tiempo de práctica.",
  Materiales: "Compartir el material y ejercicios para consultar después del curso.",
  Aplicación:
    "Acordar con cada líder una tarea concreta para aplicar lo aprendido en los 30 días siguientes.",
  Impacto: "Medir con los líderes el cambio en indicadores concretos a los 90 días.",
  Preboarding:
    "Enviar el link de pre-boarding con la agenda de la primera semana antes del ingreso.",
  "Experiencia general":
    "Mantener el formato y revisar los puntos con menor puntaje para la próxima edición.",
  Organización:
    "Elegir un lugar con mejor capacidad y accesibilidad, y comunicar la logística con anticipación.",
  Catering:
    "Pedir preferencias alimentarias en la inscripción y asegurar opciones vegetarianas y sin TACC.",
  "Fecha y horario":
    "Consultar la fecha con anticipación y considerar hacerlo dentro del horario laboral.",
  Integración: "Sumar dinámicas para que personas de distintas áreas se mezclen.",
  Objetivos: "Comunicar los objetivos de la jornada antes del encuentro.",
  Contenido: "Diseñar actividades conectadas con los desafíos reales del equipo.",
  Resultados:
    "Cerrar cada jornada con acuerdos, responsables y fechas, y revisarlos a los 30 días.",
};

/** Calcula todo el análisis a partir de las respuestas. `previous` es la edición anterior (si hay). */
export function analyzeSurvey(
  run: SurveyRun,
  invited: PayrollPerson[],
  responses: SurveyResponse[],
  previous?: {
    run: SurveyRun;
    analysis: { overall: Favorability; dims: { name: string; fav: number }[] };
  },
) {
  const scaleQs = run.questions.filter((q) => q.type === "escala");
  const valuesOf = (qid: string, rs = responses) =>
    rs.map((r) => r.answers[qid]).filter((v): v is number => typeof v === "number");

  const questions: QuestionResult[] = scaleQs.map((q) => {
    const vals = valuesOf(q.id);
    return {
      id: q.id,
      text: q.text,
      dimension: q.dimension ?? "General",
      dist: [1, 2, 3, 4, 5].map((k) => vals.filter((v) => v === k).length),
      ...favorability(vals),
    };
  });
  const allScale = (rs: SurveyResponse[], qs = scaleQs) => qs.flatMap((q) => valuesOf(q.id, rs));
  const overall = favorability(allScale(responses));

  const dimNames = Array.from(new Set(scaleQs.map((q) => q.dimension ?? "General")));
  const dimQs = (d: string) => scaleQs.filter((q) => (q.dimension ?? "General") === d);
  const dims = dimNames
    .map((name) => ({ name, ...favorability(allScale(responses, dimQs(name))) }))
    .sort((a, b) => b.fav - a.fav);

  const nps: NpsResult[] = run.questions
    .filter((q) => q.type === "nps")
    .map((q) => {
      const vals = responses
        .map((r) => r.answers[q.id])
        .filter((v): v is number => typeof v === "number");
      const promoters = pct(vals.filter((v) => v >= 9).length, vals.length);
      const detractors = pct(vals.filter((v) => v <= 6).length, vals.length);
      return {
        id: q.id,
        label: q.dimension === "eNPS" ? "eNPS" : "NPS",
        score: promoters - detractors,
        promoters,
        detractors,
        passives: 100 - promoters - detractors,
        n: vals.length,
      };
    });
  const yesNo = run.questions
    .filter((q) => q.type === "si-no")
    .map((q) => {
      const vals = responses
        .map((r) => r.answers[q.id])
        .filter((v): v is boolean => typeof v === "boolean");
      return {
        id: q.id,
        text: q.text,
        dimension: q.dimension ?? "",
        yes: pct(vals.filter(Boolean).length, vals.length),
        n: vals.length,
      };
    });

  // Áreas (solo con 5 o más respuestas, para cuidar el anonimato).
  const areaNames = Array.from(new Set(invited.map((p) => p.dept))).sort();
  const areas: GroupResult[] = areaNames.map((name) => {
    const rs = responses.filter((r) => r.area === name);
    const inv = invited.filter((p) => p.dept === name).length;
    const show = rs.length >= MIN_GROUP;
    return {
      name,
      invited: inv,
      responses: rs.length,
      participation: pct(rs.length, inv),
      fav: show ? favorability(allScale(rs)).fav : null,
      dims: Object.fromEntries(
        dimNames.map((d) => [d, show ? favorability(allScale(rs, dimQs(d))).fav : null]),
      ),
    };
  });
  const tenureGroups = [
    { name: "Menos de 1 año", test: (m: number) => m < 12 },
    { name: "1 a 3 años", test: (m: number) => m >= 12 && m < 36 },
    { name: "Más de 3 años", test: (m: number) => m >= 36 },
  ].map((g) => {
    const rs = responses.filter((r) => g.test(r.tenureMonths));
    return {
      name: g.name,
      responses: rs.length,
      fav: rs.length >= MIN_GROUP ? favorability(allScale(rs)).fav : null,
    };
  });

  const comments = run.questions
    .filter((q) => q.type === "texto")
    .map((q) => {
      const list = responses
        .filter((r) => typeof r.answers[q.id] === "string")
        .map((r) => ({ text: r.answers[q.id] as string, area: r.area }));
      // Agrupa comentarios iguales para mostrar los temas más repetidos primero.
      const counts = new Map<string, number>();
      list.forEach((c) => counts.set(c.text, (counts.get(c.text) ?? 0) + 1));
      const top = [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([text, count]) => ({ text, count }));
      return { id: q.id, question: q.text, tone: q.tone ?? "mejora", total: list.length, top };
    });

  const participation = pct(responses.length, invited.length);
  const score = overall.fav;
  const status =
    score >= 75
      ? { label: "Sólido", tone: "good" as const }
      : score >= 60
        ? { label: "A atender", tone: "watch" as const }
        : { label: "Prioritario", tone: "risk" as const };

  // KPIs según el tipo de encuesta.
  const dimFav = (name: string) => dims.find((d) => d.name === name)?.fav;
  const kpis: Kpi[] = [
    {
      label: "Participación",
      value: `${participation}%`,
      hint: `${responses.length} de ${invited.length} personas`,
    },
  ];
  kpis.push({
    label: "Favorabilidad",
    value: `${overall.fav}%`,
    hint: `${overall.neu}% neutral · ${overall.unf}% desfavorable`,
  });
  for (const n of nps)
    kpis.push({
      label: n.label === "eNPS" ? "eNPS" : "NPS del curso",
      value: `${n.score > 0 ? "+" : ""}${n.score}`,
      hint: `${n.promoters}% promotores · ${n.detractors}% detractores`,
    });
  if (run.categoryId === "capacitacion" && dimFav("Aplicación") !== undefined)
    kpis.push({
      label: "Intención de aplicar",
      value: `${dimFav("Aplicación")}%`,
      hint: "Se sienten capaces de aplicarlo",
    });
  for (const y of yesNo)
    kpis.push({
      label:
        y.dimension === "Volvería"
          ? "Volverían a participar"
          : y.dimension === "Recompra"
            ? "Volverían a tomarlo"
            : y.text,
      value: `${y.yes}%`,
      hint: `${y.n} respuestas`,
    });
  if (kpis.length < 4)
    kpis.push({ label: "Promedio", value: `${overall.mean}`, hint: "sobre 5 puntos" });

  // ---------- Insights (todos calculados) ----------
  const insights: string[] = [];
  const best = dims[0],
    worst = dims[dims.length - 1];
  if (best && worst && best.name !== worst.name) {
    insights.push(`La fortaleza es ${best.name}: ${best.fav}% de respuestas favorables.`);
    insights.push(
      `Lo que más preocupa es ${worst.name}: ${worst.fav}% favorable y ${worst.unf}% desfavorable.`,
    );
  }
  const lowestQ = [...questions].sort((a, b) => a.fav - b.fav)[0];
  if (lowestQ && questions.length > 2)
    insights.push(
      `La afirmación con menor acuerdo es «${lowestQ.text.replace(/\.$/, "")}» (${lowestQ.fav}% favorable).`,
    );
  const shownAreas = areas.filter((a) => a.fav !== null);
  if (shownAreas.length > 1) {
    const low = [...shownAreas].sort((a, b) => (a.fav ?? 0) - (b.fav ?? 0))[0];
    const gap = overall.fav - (low.fav ?? 0);
    if (gap >= 5) {
      const lowDim = Object.entries(low.dims)
        .filter(([, v]) => v !== null)
        .sort((a, b) => (a[1] ?? 0) - (b[1] ?? 0))[0];
      insights.push(
        `${low.name} (${low.responses} respuestas) está ${gap} pp por debajo del promedio (${low.fav}% vs. ${overall.fav}%)${lowDim && dims.length > 1 ? `, sobre todo en ${lowDim[0]} (${lowDim[1]}%)` : ""}.`,
      );
    }
  }
  for (const n of nps) {
    const read =
      n.score >= 30
        ? "muy bueno"
        : n.score >= 10
          ? "positivo"
          : n.score >= 0
            ? "neutro"
            : "negativo";
    insights.push(
      `${n.label === "eNPS" ? "El eNPS" : "El NPS del curso"} es ${n.score > 0 ? "+" : ""}${n.score} (${read}): ${n.promoters}% promotores y ${n.detractors}% detractores.`,
    );
  }
  const t = tenureGroups.filter((g) => g.fav !== null);
  if (t.length > 1) {
    const hi = [...t].sort((a, b) => (b.fav ?? 0) - (a.fav ?? 0))[0],
      lo = [...t].sort((a, b) => (a.fav ?? 0) - (b.fav ?? 0))[0];
    if ((hi.fav ?? 0) - (lo.fav ?? 0) >= 6)
      insights.push(
        `Quienes tienen ${hi.name.toLowerCase()} responden ${(hi.fav ?? 0) - (lo.fav ?? 0)} pp más favorable que quienes tienen ${lo.name.toLowerCase()}.`,
      );
  }
  const lowPart = areas
    .filter((a) => a.invited >= MIN_GROUP)
    .sort((a, b) => a.participation - b.participation)[0];
  if (lowPart && participation - lowPart.participation >= 12)
    insights.push(
      `La participación fue ${participation}%, pero en ${lowPart.name} quedó en ${lowPart.participation}%: conviene reforzar la difusión ahí.`,
    );
  let comparison: { name: string; delta: number; dims: { name: string; delta: number }[] } | null =
    null;
  if (previous) {
    const delta = overall.fav - previous.analysis.overall.fav;
    const dimDeltas = dims
      .map((d) => ({
        name: d.name,
        delta: d.fav - (previous.analysis.dims.find((p) => p.name === d.name)?.fav ?? d.fav),
      }))
      .filter((d) => d.delta !== 0)
      .sort((a, b) => a.delta - b.delta);
    comparison = { name: previous.run.name, delta, dims: dimDeltas };
    const up = dimDeltas[dimDeltas.length - 1],
      down = dimDeltas[0];
    insights.push(
      `Frente a «${previous.run.name}», la favorabilidad ${delta > 0 ? `subió ${delta} pp` : delta < 0 ? `bajó ${-delta} pp` : "se mantuvo"}${up && up.delta > 0 ? `; ${up.name} mejoró ${up.delta} pp` : ""}${down && down.delta < 0 ? ` y ${down.name} cayó ${-down.delta} pp` : ""}.`,
    );
  }

  // ---------- Plan de acción ----------
  const weakDims = dims
    .filter((d) => d.fav < 75)
    .slice(-2)
    .reverse();
  const plan = {
    general: weakDims.map((d) => ({
      focus: `${d.name} · ${d.fav}% favorable`,
      action:
        ACTIONS[d.name] ?? `Profundizar en entrevistas qué está detrás del resultado en ${d.name}.`,
    })),
    areas: shownAreas
      .filter((a) => (a.fav ?? 100) < overall.fav - 4)
      .sort((a, b) => (a.fav ?? 0) - (b.fav ?? 0))
      .slice(0, 2)
      .map((a) => {
        const [dim, val] = Object.entries(a.dims)
          .filter(([, v]) => v !== null)
          .sort((x, y) => (x[1] ?? 0) - (y[1] ?? 0))[0] ?? ["General", a.fav];
        return {
          area: a.name,
          focus: `${dim} · ${val}% favorable`,
          action: `Revisar los resultados con el líder de ${a.name} y acordar 1 o 2 acciones sobre ${dim.toLowerCase()} con seguimiento en 60 días.`,
        };
      }),
    closing:
      "Compartir estos resultados con todas las personas que respondieron dentro de las próximas 2 semanas, junto con los compromisos asumidos.",
  };

  return {
    run,
    invited: invited.length,
    responses: responses.length,
    participation,
    overall,
    score,
    status,
    kpis,
    questions,
    dims,
    nps,
    yesNo,
    areas,
    tenureGroups,
    comments,
    insights,
    plan,
    comparison,
  };
}

/** Todas las corridas de una plantilla, ordenadas por fecha (para ver la evolución). */
export function seriesOf(run: SurveyRun, runs: SurveyRun[]) {
  return runs
    .filter((r) => r.templateId === run.templateId && r.area === run.area)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Analiza una corrida comparándola con la edición anterior de la misma plantilla y área. */
export function analyzeRun(run: SurveyRun, runs: SurveyRun[], people: PayrollPerson[]) {
  const series = seriesOf(run, runs);
  const idx = series.findIndex((r) => r.id === run.id);
  const prevRun = idx > 0 ? series[idx - 1] : undefined;
  const prev = prevRun
    ? (() => {
        const g = generateResponses(prevRun, people);
        return { run: prevRun, analysis: analyzeSurvey(prevRun, g.invited, g.responses) };
      })()
    : undefined;
  const g = generateResponses(run, people);
  const analysis = analyzeSurvey(run, g.invited, g.responses, prev);
  const trend = series.slice(0, idx + 1).map((r) => {
    const a =
      r.id === run.id
        ? analysis
        : (() => {
            const x = generateResponses(r, people);
            return analyzeSurvey(r, x.invited, x.responses);
          })();
    return {
      name: r.name,
      date: r.date,
      fav: a.overall.fav,
      participation: a.participation,
      nps: a.nps[0]?.score ?? null,
    };
  });
  return { ...analysis, trend, rawResponses: g.responses };
}

/** CSV con todas las respuestas (anónimas): una fila por persona, una columna por pregunta. */
export function responsesCsv(run: SurveyRun, responses: SurveyResponse[]) {
  const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const header = ["Respuesta", "Área", "Antigüedad (meses)", ...run.questions.map((x) => x.text)];
  const rows = responses.map((r) => [
    r.id,
    r.area,
    r.tenureMonths,
    ...run.questions.map((x) => {
      const v = r.answers[x.id];
      return typeof v === "boolean" ? (v ? "Sí" : "No") : (v ?? "");
    }),
  ]);
  return [header, ...rows].map((row) => row.map(q).join(",")).join("\r\n");
}

/** Convierte una encuesta lanzada en una corrida finalizada, con las preguntas que se enviaron. */
export function runFromLaunched(
  l: {
    id: string;
    name: string;
    templateId: string;
    categoryId: string;
    area: string;
    questions?: Question[];
  },
  date: string,
  cats: SurveyCategory[] = DEFAULT_CATEGORIES,
): SurveyRun {
  const questions = l.questions ?? findTemplate(l.templateId, cats)?.template.questions ?? [];
  return {
    id: l.id,
    name: l.name,
    templateId: l.templateId,
    categoryId: l.categoryId,
    area: l.area,
    date,
    questions,
    profile: { participation: 0.78 },
  };
}
