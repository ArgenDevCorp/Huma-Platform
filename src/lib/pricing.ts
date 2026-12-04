// Planes de la web pública: precio por colaborador activo con un mínimo mensual por plan.
// El pago anual equivale a 10 meses (2 meses gratis).

export type PricingPlanId = "esencial" | "pro" | "humaplus";
export type PricingPlan = {
  id: PricingPlanId;
  name: string;
  tagline: string;
  perSeat: number;
  minimum: number;
  admins: number;
  support: string;
  includes: string[];
  cta: string;
  recommended?: boolean;
};

export const PRICING_PLANS: PricingPlan[] = [
  {
    id: "esencial",
    name: "Esencial",
    tagline: "Ordenar y centralizar",
    perSeat: 3.5,
    minimum: 150,
    admins: 2,
    support: "Email",
    includes: [
      "Mi equipo: base de colaboradores",
      "Onboarding y offboarding con checklists",
      "Legajos y documentos",
      "Plantillas",
      "Resumen con indicadores básicos",
      "Alertas de vencimientos y pendientes",
      "Soporte por email",
    ],
    cta: "Elegir Esencial",
  },
  {
    id: "pro",
    name: "Pro",
    tagline: "Decidir con datos",
    perSeat: 5.5,
    minimum: 250,
    admins: 5,
    support: "WhatsApp y email",
    recommended: true,
    includes: [
      "Todo lo de Esencial",
      "Analytics completo",
      "Encuestas + resúmenes inteligentes",
      "Onboarding y offboarding automáticos: el checklist se completa solo",
      "Exportación de reportes",
      "Soporte por WhatsApp y email",
    ],
    cta: "Elegir Pro",
  },
  {
    id: "humaplus",
    name: "HUMA+",
    tagline: "Atención VIP + especialista en RR.HH.",
    perSeat: 8,
    minimum: 400,
    admins: 10,
    support: "Atención VIP",
    includes: [
      "Todo lo de Pro",
      "Implementación y migración incluidas",
      "2 h mensuales de consultoría con especialista en RR.HH.",
      "Reporte trimestral con recomendaciones",
      "Atención VIP: tus consultas pasan primero",
    ],
    cta: "Elegir HUMA+",
  },
];

export const MAX_SEATS = 200;
export const ANNUAL_MONTHS = 10;
export const SETUP_FEE = 250;

/** Total mensual: colaboradores × precio por colaborador, nunca menos que el mínimo del plan. */
export const monthlyTotal = (plan: PricingPlan, seats: number) =>
  Math.max(seats * plan.perSeat, plan.minimum);
/** Total anual: 10 meses (2 meses gratis). */
export const annualTotal = (plan: PricingPlan, seats: number) =>
  monthlyTotal(plan, seats) * ANNUAL_MONTHS;

/** "USD 5,50", "USD 275", "USD 1.600": coma decimal y punto de miles. */
export const usd = (n: number) =>
  `USD ${n.toLocaleString("es-AR", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

// Filas de la tabla comparativa: true (incluido), false (no) o un texto.
export const COMPARISON: {
  label: string;
  values: [boolean | string, boolean | string, boolean | string];
}[] = [
  { label: "Mi equipo: base de colaboradores", values: [true, true, true] },
  { label: "Legajos y documentos", values: [true, true, true] },
  { label: "Plantillas", values: [true, true, true] },
  { label: "Resumen con indicadores básicos", values: [true, true, true] },
  { label: "Alertas de vencimientos y pendientes", values: [true, true, true] },
  { label: "Onboarding y offboarding con checklists", values: [true, true, true] },
  { label: "Onboarding y offboarding automáticos", values: [false, true, true] },
  { label: "Analytics completo", values: [false, true, true] },
  { label: "Encuestas + resúmenes inteligentes", values: [false, true, true] },
  { label: "Exportación de reportes", values: [false, true, true] },
  { label: "Implementación y migración", values: [false, false, true] },
  { label: "Consultoría con especialista en RR.HH.", values: [false, false, true] },
  { label: "Reporte trimestral", values: [false, false, true] },
  { label: "Soporte", values: ["Email", "WhatsApp y email", "Atención VIP"] },
  { label: "Admins", values: ["2", "5", "10"] },
  { label: "Líderes", values: ["Ilimitados", "Ilimitados", "Ilimitados"] },
];

/** Opciones de "Plan de interés" del formulario de contacto. */
export const INTEREST_OPTIONS = [
  "Esencial",
  "Pro",
  "HUMA+",
  "Empresas (+200)",
  "Clientes Fundadores",
  "Todavía no sé",
];
