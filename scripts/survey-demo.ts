/**
 * Synthetic survey responses for the demo organization (docs/B5-DESIGN.md section 7, B5 T6).
 *
 * The seeded pseudo-random generator that used to live in the app (src/lib/survey-results.ts)
 * moved here: the app never invents results again. admin:seed-demo uses it to create closed
 * campaigns with real (synthetic) responses in the demo company, so the report and Analytics
 * show data computed on the server with the minimum of 5 applied there.
 *
 * Pure module (no database): deterministic for the same roster, so a reseed of the same
 * organization produces the same answers. Comment texts are Spanish (the demo company's locale).
 */
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import type { DimensionKey, SurveyQuestion, TenureBand } from "../src/lib/surveys/types";

type Tone = "positive" | "negative";

/** Minimum group size the server applies (docs/B5-DESIGN.md section 1). */
export const MIN_GROUP = 5;

/** How a demo campaign responds: shifts per dimension, weakest area, overall mood. */
export type DemoProfile = {
  dims?: Partial<Record<DimensionKey, number>>;
  /** Department name (demo roster) that scores lowest. */
  weakArea?: string;
  mood?: number;
  participation?: number;
};

export type DemoCampaign = {
  humaKey: string;
  name: string;
  /** Last day of the campaign (YYYY-MM-DD); it opened `days` days before. */
  closesOn: string;
  days: number;
  profile: DemoProfile;
  /** Invite a fixed-size random subset instead of everyone active (e.g. a course). */
  invited?: number;
  /** Leave exactly one department under the minimum so the report shows suppression. */
  smallArea?: boolean;
};

/**
 * Four closed campaigns (section 7): two editions of clima-anual (edition comparison), one pulse
 * and one training. Names are the idempotency key of admin:seed-demo: never change them.
 */
export const DEMO_CAMPAIGNS: DemoCampaign[] = [
  {
    humaKey: "clima-anual",
    name: "Clima laboral 2025",
    closesOn: "2025-06-20",
    days: 21,
    smallArea: true,
    profile: {
      dims: {
        recognition: -0.65,
        compensation: -0.75,
        communication: -0.35,
        balance: -0.2,
        collaboration: 0.4,
        engagement: 0.15,
      },
      weakArea: "Ventas",
      participation: 0.74,
    },
  },
  {
    humaKey: "clima-anual",
    name: "Clima laboral 2026",
    closesOn: "2026-06-19",
    days: 21,
    smallArea: true,
    profile: {
      dims: {
        recognition: -0.5,
        compensation: -0.65,
        communication: -0.05,
        balance: -0.15,
        collaboration: 0.45,
        development: 0.1,
        engagement: 0.2,
      },
      weakArea: "Soporte",
      participation: 0.82,
    },
  },
  {
    humaKey: "pulse-mensual",
    name: "Pulso mensual · Octubre 2026",
    closesOn: "2026-10-27",
    days: 10,
    smallArea: true,
    profile: {
      dims: { recognition: -0.2, development: -0.3, role_clarity: 0.3 },
      mood: 0.05,
      weakArea: "Operaciones",
      participation: 0.73,
    },
  },
  {
    humaKey: "cap-interna",
    name: "Capacitación: Feedback efectivo para líderes",
    closesOn: "2026-09-12",
    days: 7,
    invited: 26,
    profile: {
      dims: { facilitator: 0.55, relevance: 0.35, pace: -0.55, materials: 0.1, application: 0.05 },
      mood: 0.15,
      participation: 0.92,
    },
  },
];

/** A demo employee as the generator needs it (ids are opaque strings). */
export type DemoPerson = {
  id: string;
  departmentId: string | null;
  departmentName: string | null;
  locationId: string | null;
  hireDate: string;
  exitDate: string | null;
  hasWorkEmail: boolean;
};

/** One row for `survey_seed_responses` (no person, no invitation: section 1). */
export type DemoResponseRow = {
  submittedOn: string;
  departmentId: string | null;
  locationId: string | null;
  tenureBand: TenureBand;
  answers: Record<string, number | boolean | string>;
};

// ---------- Seeded randomness ----------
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

const DAY = 86400000;
const addDays = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const addYears = (iso: string, years: number) =>
  `${Number(iso.slice(0, 4)) + years}${iso.slice(4, 10)}`;

/** Same rule as private.survey_tenure_band (hire date vs the day of the answer). */
export function tenureBand(hireDate: string, on: string): TenureBand {
  if (hireDate > addYears(on, -1)) return "lt_1y";
  if (hireDate >= addYears(on, -3)) return "y1_3";
  return "gt_3y";
}

/** Opening day of a demo campaign. */
export const opensOn = (c: DemoCampaign) => addDays(c.closesOn, -c.days);

// ---------- Comments ----------
// For what is valued, the person's best-scored dimension is used; for what would be improved,
// the worst. That way the comment matches their own answers.
const COMMENTS: Record<string, Record<Tone, string[]>> = {
  wellbeing: {
    positive: [
      "Se respira buen ambiente y eso hace la diferencia.",
      "Me siento bien acá, se nota que importa cómo estamos.",
    ],
    negative: [
      "Hay semanas muy intensas que terminan pasando factura.",
      "Estaría bueno tener algún espacio o beneficio de bienestar.",
    ],
  },
  workload: {
    positive: ["Los tiempos son razonables y se respetan."],
    negative: [
      "Hay más trabajo que personas; priorizar ayudaría mucho.",
      "Llegan pedidos urgentes a último momento todo el tiempo.",
    ],
  },
  resources: {
    positive: ["Tenemos buenas herramientas para trabajar."],
    negative: [
      "Las herramientas que usamos están desactualizadas.",
      "Tardaron casi dos semanas en darme los accesos que necesitaba.",
    ],
  },
  recognition: {
    positive: [
      "Cuando algo sale bien, se celebra.",
      "Mi líder siempre destaca el trabajo del equipo.",
    ],
    negative: [
      "Los logros pasan desapercibidos si no son de los proyectos grandes.",
      "Un simple 'gracias' más seguido haría la diferencia.",
      "Siento que solo se nota cuando algo sale mal.",
    ],
  },
  engagement: {
    positive: [
      "Creo en lo que hacemos y me motiva.",
      "Me siento orgulloso/a de contar dónde trabajo.",
    ],
    negative: ["Me cuesta ver el propósito de algunas tareas."],
  },
  role_clarity: {
    positive: ["Tengo claro qué se espera de mí."],
    negative: ["Las prioridades cambian seguido y no siempre se explica por qué."],
  },
  leadership: {
    positive: ["Mi líder está presente y me apoya.", "Tenemos 1:1 seguidos y son muy útiles."],
    negative: [
      "Me gustaría tener 1:1 más seguido con mi líder.",
      "Falta feedback concreto sobre cómo mejorar.",
      "Las decisiones de arriba llegan sin contexto.",
    ],
  },
  development: {
    positive: ["Aprendo algo nuevo todo el tiempo."],
    negative: [
      "No tengo claro cómo es el plan de carrera en mi área.",
      "Me gustaría tener presupuesto para capacitarme.",
      "Siento que hace tiempo estoy estancado/a en el mismo rol.",
    ],
  },
  balance: {
    positive: ["Puedo organizar mi vida personal sin problema."],
    negative: [
      "Siguen llegando mensajes fuera de horario.",
      "Cuesta desconectarse, sobre todo en los cierres de mes.",
    ],
  },
  flexibility: {
    positive: [
      "La flexibilidad horaria es lo mejor que tenemos.",
      "Poder trabajar remoto algunos días me cambió la rutina.",
    ],
    negative: ["Me gustaría más flexibilidad para elegir días remotos."],
  },
  satisfaction: {
    positive: ["Disfruto mucho mi trabajo diario."],
    negative: ["Algunas tareas repetitivas se podrían automatizar."],
  },
  communication: {
    positive: ["Nos enteramos de las novedades a tiempo."],
    negative: [
      "Muchas veces nos enteramos de las cosas por pasillo.",
      "Estaría bueno un resumen mensual de lo que pasa en la empresa.",
      "Falta comunicación entre áreas.",
    ],
  },
  collaboration: {
    positive: [
      "El equipo es lo mejor: siempre hay alguien para ayudar.",
      "La buena onda con mis compañeros.",
    ],
    negative: ["Entre áreas cuesta coordinar."],
  },
  compensation: {
    positive: ["Los beneficios son buenos."],
    negative: [
      "Los ajustes de sueldo quedan por detrás de la inflación.",
      "Faltan bandas salariales claras.",
      "Me gustaría entender cómo se definen los aumentos.",
    ],
  },
  work_conditions: {
    positive: ["La oficina es cómoda y tiene todo lo necesario."],
    negative: [
      "La computadora que tengo ya no da más.",
      "Falta espacio para reuniones en la oficina.",
    ],
  },
  culture: {
    positive: ["Los valores no son solo un cartel, se viven."],
    negative: ["Los valores se dicen pero no siempre se aplican en las decisiones."],
  },
  belonging: {
    positive: ["Desde el primer día me sentí parte del equipo.", "Me recibieron súper bien."],
    negative: ["Trabajando remoto, a veces me siento un poco afuera."],
  },
  inclusion: {
    positive: ["Se respeta a todas las personas por igual."],
    negative: ["Faltan más voces diversas en los puestos de liderazgo."],
  },
  equity: {
    positive: ["Las oportunidades son para todos."],
    negative: ["No es claro cómo se eligen las personas para las promociones."],
  },
  relevance: {
    positive: ["El contenido aplica directo a mi día a día."],
    negative: ["Parte del contenido no aplica a mi puesto."],
  },
  facilitator: {
    positive: ["La persona que dio el curso explicó muy bien y con ejemplos reales."],
    negative: ["Hubo temas que se explicaron muy rápido."],
  },
  pace: {
    positive: ["La duración fue justa."],
    negative: ["Fue muy largo; mejor dividirlo en dos encuentros.", "Faltó tiempo para practicar."],
  },
  materials: {
    positive: ["Los ejercicios prácticos ayudaron mucho."],
    negative: ["Estaría bueno tener el material para consultar después."],
  },
  application: {
    positive: ["Ya tengo ideas concretas para aplicar esta semana."],
    negative: ["Me faltan casos de mi área para practicar."],
  },
  impact: {
    positive: ["Noté mejoras en cómo doy feedback."],
    negative: ["Todavía no vi un cambio en los resultados."],
  },
  preboarding: {
    positive: ["Antes de empezar ya sabía cómo iba a ser mi primera semana."],
    negative: ["Me hubiera gustado recibir información antes del primer día."],
  },
  overall: {
    positive: [
      "La pasamos muy bien, se notó el esfuerzo de la organización.",
      "Muy buena energía en general.",
    ],
    negative: ["Algo más corto y dinámico estaría mejor."],
  },
  organization: {
    positive: ["Todo estuvo muy bien organizado."],
    negative: ["El lugar quedó chico para tanta gente.", "Llegar fue complicado sin auto."],
  },
  catering: {
    positive: ["La comida estuvo buenísima."],
    negative: ["Faltaron opciones vegetarianas y sin TACC.", "La comida se terminó temprano."],
  },
  schedule: {
    positive: ["El horario fue ideal."],
    negative: [
      "Un viernes a la noche es difícil para quienes tienen hijos.",
      "Mejor hacerlo dentro del horario laboral.",
    ],
  },
  integration: {
    positive: ["Pude conocer gente de otras áreas.", "Me sentí más cerca de mi equipo."],
    negative: ["Cada área terminó con su grupo; faltó alguna dinámica para mezclarnos."],
  },
  goals: {
    positive: ["Teníamos claro para qué estábamos ahí."],
    negative: ["No quedó claro cuál era el objetivo de la jornada."],
  },
  content: {
    positive: ["Los talleres fueron muy útiles."],
    negative: ["Algunas actividades se sintieron de relleno."],
  },
  results: {
    positive: ["Salimos con un plan concreto."],
    negative: [
      "Hablamos mucho pero faltaron acuerdos concretos.",
      "Falta un seguimiento de lo que acordamos.",
    ],
  },
  general: {
    positive: ["La gente y el buen clima.", "La flexibilidad y la confianza."],
    negative: ["Más espacios para dar feedback.", "Mejorar la comunicación entre áreas."],
  },
};
/** Open questions whose content does not depend on a dimension. */
const QUESTION_COMMENTS: Record<string, string[]> = {
  "cap-interna-comment-value": [
    "Voy a preparar los 1:1 con preguntas en vez de solo dar indicaciones.",
    "Empezar a dar feedback en el momento y no esperar a la evaluación.",
    "Usar el modelo SBI para dar feedback.",
    "Pedir feedback a mi equipo una vez por mes.",
  ],
  "ev-aniv-comment-value": [
    "¡Feliz aniversario! Orgulloso/a de ser parte.",
    "Gracias por la confianza, por muchos años más.",
    "Que sigamos creciendo así, juntos.",
  ],
};

// ---------- Invited and responses ----------
/** Invited people: active during the whole campaign with a work mail (decision 12). */
export function invitedFor(c: DemoCampaign, people: DemoPerson[]): DemoPerson[] {
  const day = opensOn(c);
  let pool = people
    .filter((p) => p.hasWorkEmail && p.hireDate <= day && (!p.exitDate || p.exitDate > c.closesOn))
    .sort((a, b) => a.id.localeCompare(b.id));
  if (c.invited && c.invited < pool.length) {
    const rand = rng(hash(`${c.name}-invited`));
    pool = pool
      .map((p) => ({ p, k: rand() }))
      .sort((a, b) => a.k - b.k)
      .slice(0, c.invited)
      .map((x) => x.p);
  }
  return pool;
}

type Draft = { person: DemoPerson; responds: boolean; row: DemoResponseRow };

/**
 * Responses of one campaign. Every invited person gets a deterministic answer set; who responds
 * follows the participation of the profile (lower in the weak area). With `smallArea`, every
 * department is topped up to the minimum when it has enough invited people, except the smallest
 * one, which is cut to MIN_GROUP - 2 answers so the report shows a hidden group.
 */
export function generateResponses(
  c: DemoCampaign,
  questions: SurveyQuestion[],
  people: DemoPerson[],
): { invited: number; rows: DemoResponseRow[] } {
  const invited = invitedFor(c, people);
  const rand = rng(hash(c.name));
  const profile = c.profile;
  const areaOffset = new Map<string, number>();
  const offsetOf = (area: string) => {
    if (!areaOffset.has(area))
      areaOffset.set(area, area === profile.weakArea ? -0.45 : (rand() - 0.55) * 0.35);
    return areaOffset.get(area)!;
  };
  const first = opensOn(c);
  const drafts: Draft[] = invited.map((p) => {
    const off = offsetOf(p.departmentName ?? "");
    // The most dissatisfied areas also participate a bit less.
    const participation = clamp((profile.participation ?? 0.8) + off * 0.25, 0.3, 0.98);
    const responds = rand() <= participation;
    const submittedOn = addDays(first, Math.floor(rand() * (c.days + 1)));
    const band = tenureBand(p.hireDate, submittedOn);
    const tenureEffect = band === "lt_1y" ? 0.12 : band === "y1_3" ? -0.05 : 0;
    const latent = 4 + (profile.mood ?? 0) + off + tenureEffect + gauss(rand) * 0.5;
    const answers: DemoResponseRow["answers"] = {};
    const byDim: Record<string, number[]> = {};
    for (const q of questions) {
      const shift = (q.dimension && profile.dims?.[q.dimension]) || 0;
      if (q.type === "scale") {
        const v = clamp(Math.round(latent + shift + gauss(rand) * 0.6), 1, 5);
        answers[q.id] = v;
        (byDim[q.dimension ?? "general"] ??= []).push(v);
      } else if (q.type === "nps") {
        answers[q.id] = clamp(
          Math.round(((latent + shift - 1) / 4) * 10 + 0.6 + gauss(rand) * 1.1),
          0,
          10,
        );
      } else if (q.type === "yes_no") {
        answers[q.id] = latent + shift + gauss(rand) * 0.5 > 3.1;
      }
    }
    // Open comments: about half respond, based on their own answers.
    const dims = Object.entries(byDim)
      .map(([d, vs]) => [d, vs.reduce((s, v) => s + v, 0) / vs.length] as const)
      .sort((a, b) => b[1] - a[1]);
    for (const q of questions.filter((x) => x.type === "text")) {
      if (rand() > 0.5) continue;
      const tone: Tone = q.tone ?? "negative";
      const dim = tone === "positive" ? dims[0]?.[0] : dims[dims.length - 1]?.[0];
      const bank =
        QUESTION_COMMENTS[q.id] ?? COMMENTS[dim ?? "general"]?.[tone] ?? COMMENTS.general[tone];
      answers[q.id] = bank[Math.floor(rand() * bank.length)];
    }
    return {
      person: p,
      responds,
      row: {
        submittedOn,
        departmentId: p.departmentId,
        locationId: p.locationId,
        tenureBand: band,
        answers,
      },
    };
  });

  if (c.smallArea) adjustAreas(drafts);
  return { invited: invited.length, rows: drafts.filter((d) => d.responds).map((d) => d.row) };
}

/** Exactly one department under the minimum; the rest at MIN_GROUP or more when possible. */
function adjustAreas(drafts: Draft[]) {
  const byDept = new Map<string, Draft[]>();
  for (const d of drafts) {
    const key = d.person.departmentId ?? "none";
    byDept.set(key, [...(byDept.get(key) ?? []), d]);
  }
  const small = [...byDept.entries()]
    .filter(([, ds]) => ds.length >= MIN_GROUP - 2)
    .sort((a, b) => a[1].length - b[1].length || a[0].localeCompare(b[0]))[0]?.[0];
  for (const [key, ds] of byDept) {
    if (key === small) {
      let kept = 0;
      for (const d of ds) {
        d.responds = kept < MIN_GROUP - 2;
        if (d.responds) kept++;
      }
      continue;
    }
    let count = ds.filter((d) => d.responds).length;
    for (const d of ds) {
      if (count >= MIN_GROUP) break;
      if (!d.responds) {
        d.responds = true;
        count++;
      }
    }
  }
}

// ---------- Catalog under Bun ----------
type CatalogModule = typeof import("../src/lib/surveys/catalog");
let catalogModule: Promise<CatalogModule> | null = null;

/**
 * The survey catalog (src/lib/surveys/catalog.ts) reads its texts through the i18n catalogs,
 * which Vite discovers with `import.meta.glob`; Bun has no such function. Admin scripts load it
 * through this runtime plugin, which rewrites the two glob calls of src/locales/index.ts into
 * static imports of the same namespace files. Only for scripts: the app is built by Vite.
 */
export function loadSurveyCatalog(): Promise<CatalogModule> {
  catalogModule ??= (async () => {
    Bun.plugin({
      name: "vite-import-meta-glob-locales",
      setup(build) {
        build.onLoad({ filter: /[\\/]src[\\/]locales[\\/]index\.ts$/ }, async (args) => {
          let source = await Bun.file(args.path).text();
          const imports: string[] = [];
          for (const lang of ["es", "en"]) {
            const files = readdirSync(join(dirname(args.path), lang)).filter((f) =>
              f.endsWith(".ts"),
            );
            const entries = files.map((f, i) => {
              imports.push(`import * as __${lang}${i} from "./${lang}/${f}";`);
              return `"./${lang}/${f}": __${lang}${i}`;
            });
            source = source.replace(
              `import.meta.glob<Module>("./${lang}/*.ts", { eager: true })`,
              `({ ${entries.join(", ")} } as Record<string, Module>)`,
            );
          }
          if (source.includes("import.meta.glob")) throw new Error("locales shim out of date");
          return { contents: [...imports, source].join(String.fromCharCode(10)), loader: "ts" };
        });
      },
    });
    return import("../src/lib/surveys/catalog");
  })();
  return catalogModule;
}
