export const kpis = {
  totalHires: 142,
  totalExits: 38,
  turnoverRate: 8.4,
  topTurnoverDept: "Ventas",
  satisfaction: 4.3,
  newHiresThisMonth: 17,
};

export const hiringTrend = [
  { month: "Ene", hires: 8, exits: 3 },
  { month: "Feb", hires: 12, exits: 4 },
  { month: "Mar", hires: 15, exits: 5 },
  { month: "Abr", hires: 10, exits: 6 },
  { month: "May", hires: 18, exits: 4 },
  { month: "Jun", hires: 14, exits: 3 },
  { month: "Jul", hires: 20, exits: 5 },
  { month: "Ago", hires: 17, exits: 4 },
  { month: "Sep", hires: 13, exits: 2 },
  { month: "Oct", hires: 15, exits: 1 },
  { month: "Nov", hires: 12, exits: 0 },
  { month: "Dic", hires: 8, exits: 1 },
];

export const satisfactionTrend = [
  { quarter: "T1 '24", score: 3.9 },
  { quarter: "T2 '24", score: 4.0 },
  { quarter: "T3 '24", score: 4.1 },
  { quarter: "T4 '24", score: 4.2 },
  { quarter: "T1 '25", score: 4.3 },
  { quarter: "T2 '25", score: 4.3 },
];

export const departmentTurnover = [
  { name: "Ventas", value: 14.2 },
  { name: "Soporte", value: 11.5 },
  { name: "Ingeniería", value: 6.1 },
  { name: "Marketing", value: 8.8 },
  { name: "Diseño", value: 5.2 },
  { name: "Operaciones", value: 7.4 },
];

export const retentionData = [
  { month: "M1", retention: 100 },
  { month: "M3", retention: 96 },
  { month: "M6", retention: 92 },
  { month: "M12", retention: 87 },
  { month: "M18", retention: 81 },
  { month: "M24", retention: 76 },
];

export const employees = [
  { id: "E-1042", name: "Ana Martínez", role: "Diseñadora de Producto", dept: "Diseño", country: "España", office: "Madrid", status: "Activo", joined: "2023-04-12", birthday: "1992-06-04" },
  { id: "E-1043", name: "Lucas Pereira", role: "Ingeniero Backend", dept: "Ingeniería", country: "Argentina", office: "Buenos Aires", status: "Activo", joined: "2022-11-03", birthday: "1989-06-12" },
  { id: "E-1044", name: "Sofía Almeida", role: "HR Partner", dept: "Personas", country: "Portugal", office: "Lisboa", status: "Onboarding", joined: "2025-05-02", birthday: "1995-07-20" },
  { id: "E-1045", name: "Liam Carter", role: "Ejecutivo de Ventas", dept: "Ventas", country: "EE.UU.", office: "Nueva York", status: "Activo", joined: "2024-01-19", birthday: "1990-06-28" },
  { id: "E-1046", name: "Yuki Tanaka", role: "Analista de Datos", dept: "Analítica", country: "Japón", office: "Tokio", status: "Activo", joined: "2024-09-23", birthday: "1993-08-02" },
  { id: "E-1047", name: "Mateo Rivera", role: "Líder de Soporte", dept: "Soporte", country: "México", office: "CDMX", status: "Activo", joined: "2021-06-10", birthday: "1987-06-18" },
  { id: "E-1048", name: "Priya Shah", role: "Gerente de Marketing", dept: "Marketing", country: "Reino Unido", office: "Londres", status: "Activo", joined: "2023-08-14", birthday: "1991-07-05" },
  { id: "E-1049", name: "Noah Becker", role: "Ingeniero DevOps", dept: "Ingeniería", country: "Alemania", office: "Berlín", status: "Onboarding", joined: "2025-05-15", birthday: "1994-06-22" },
];

export const departments = [
  { name: "Ingeniería", lead: "Lucas Pereira", headcount: 48 },
  { name: "Ventas", lead: "Liam Carter", headcount: 32 },
  { name: "Diseño", lead: "Ana Martínez", headcount: 12 },
  { name: "Marketing", lead: "Priya Shah", headcount: 14 },
  { name: "Soporte", lead: "Mateo Rivera", headcount: 22 },
  { name: "Personas", lead: "Sofía Almeida", headcount: 8 },
];

export const onboardingTasks = [
  { id: 1, title: "Firmar carta de oferta", done: true },
  { id: 2, title: "Subir DNI y documentos fiscales", done: true },
  { id: 3, title: "Completar perfil personal", done: true },
  { id: 4, title: "Ver video introductorio de la empresa", done: false },
  { id: 5, title: "Conocer a tu buddy asignado", done: false },
  { id: 6, title: "Configurar workstation y herramientas", done: false },
  { id: 7, title: "Encuesta de primera semana", done: false },
];

export const automations = [
  { id: 1, title: "Enviar mail de bienvenida", who: "Sofía Almeida", when: "Hoy, 09:00", status: "Pendiente", type: "email" },
  { id: 2, title: "Enviar encuesta de 30 días", who: "Noah Becker", when: "Mañana, 10:00", status: "Programada", type: "survey" },
  { id: 3, title: "Recordatorio: 1:1 con buddy", who: "Sofía Almeida", when: "Jueves, 15:00", status: "Programada", type: "reminder" },
  { id: 4, title: "Felicitar cumpleaños", who: "Lucas Pereira", when: "12 jun, 09:00", status: "Programada", type: "birthday" },
  { id: 5, title: "Encuesta de clima trimestral", who: "Toda la empresa", when: "1 jul, 09:00", status: "Programada", type: "survey" },
];

export const surveys = [
  { id: "S-01", name: "Pulse de Compromiso T2", type: "Pulse", responses: 184, total: 210, status: "Activa" },
  { id: "S-02", name: "Nuevos ingresos · 30 días", type: "Onboarding", responses: 12, total: 17, status: "Activa" },
  { id: "S-03", name: "Encuesta anual de clima", type: "Trimestral", responses: 198, total: 210, status: "Cerrada" },
  { id: "S-04", name: "Feedback a managers", type: "Anónima", responses: 64, total: 120, status: "Activa" },
];

export const surveyInsights = [
  { type: "positive", text: "El 70% de los empleados se siente satisfecho con su rol.", metric: "70%" },
  { type: "warning", text: "El área de Ventas presenta el mayor nivel de estrés reportado.", metric: "Ventas" },
  { type: "positive", text: "Los nuevos ingresos valoran muy positivamente el onboarding.", metric: "4.6/5" },
  { type: "neutral", text: "La satisfacción con el liderazgo se mantiene estable este trimestre.", metric: "4.2/5" },
  { type: "warning", text: "Crece la demanda de flexibilidad horaria en Soporte.", metric: "+18%" },
];

export const surveyThermometers = [
  { label: "Compromiso", value: 78 },
  { label: "Bienestar", value: 71 },
  { label: "Liderazgo", value: 82 },
  { label: "Cultura", value: 86 },
  { label: "Crecimiento", value: 64 },
];

export const heatmap = [
  { dept: "Ingeniería", scores: [4.4, 4.2, 4.5, 4.1, 4.3] },
  { dept: "Ventas", scores: [3.6, 3.8, 3.9, 3.5, 3.7] },
  { dept: "Diseño", scores: [4.6, 4.5, 4.7, 4.4, 4.6] },
  { dept: "Soporte", scores: [3.9, 4.0, 3.8, 4.1, 4.0] },
  { dept: "Marketing", scores: [4.2, 4.3, 4.0, 4.1, 4.2] },
  { dept: "Personas", scores: [4.7, 4.6, 4.8, 4.5, 4.7] },
];
export const heatmapDims = ["Compromiso", "Bienestar", "Crecimiento", "Liderazgo", "Cultura"];

// Calendar events for onboarding/birthdays (month-day format)
export const calendarEvents = [
  { date: "2025-06-04", type: "birthday", title: "Cumple de Ana Martínez" },
  { date: "2025-06-12", type: "birthday", title: "Cumple de Lucas Pereira" },
  { date: "2025-06-18", type: "birthday", title: "Cumple de Mateo Rivera" },
  { date: "2025-06-22", type: "birthday", title: "Cumple de Noah Becker" },
  { date: "2025-06-28", type: "birthday", title: "Cumple de Liam Carter" },
  { date: "2025-06-05", type: "onboarding", title: "Bienvenida: Sofía Almeida" },
  { date: "2025-06-15", type: "onboarding", title: "Check-in 30d: Noah Becker" },
  { date: "2025-06-20", type: "survey", title: "Encuesta de clima" },
];
