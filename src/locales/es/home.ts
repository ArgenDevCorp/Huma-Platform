export default {
  intlLocale: "es-AR",
  meta: {
    title: "Inicio",
    description:
      "Las novedades de la semana de tu equipo: próximos ingresos, bajas, cumpleaños, aniversarios y eventos.",
  },
  greeting: "Hola,",
  intro: "Te contamos las novedades de la semana.",
  newsCount_one: "{count} novedad",
  newsCount_other: "{count} novedades",
  todayCount: "{count} para hoy",
  showLess: "Ver menos",
  showMore: "Ver {count} más",
  categories: {
    holidays: {
      title: "Feriados",
      hint: "y días no laborables de esta semana",
      empty: "No hay feriados esta semana.",
      all: "Ver calendario",
    },
    hires: {
      title: "Próximos ingresos",
      hint: "por arrancar su onboarding · próximas {weeks} semanas",
      empty: "No hay ingresos en camino.",
      all: "Ver onboarding",
    },
    exits: {
      title: "Bajas",
      hint: "planificadas para esta semana",
      empty: "No hay bajas planificadas esta semana.",
      all: "Ver offboarding",
    },
    birthdays: {
      title: "Cumpleaños",
      hint: "esta semana",
      empty: "Nadie cumple años esta semana.",
      all: "Ver calendario",
    },
    anniversaries: {
      title: "Aniversarios",
      hint: "esta semana",
      empty: "No hay aniversarios esta semana.",
      all: "Ver calendario",
    },
    events: {
      title: "Eventos",
      hint: "esta semana",
      empty: "No hay eventos de la empresa esta semana.",
      all: "Ver calendario",
    },
  },
  week: {
    sameMonth: "Semana del {start} al {end} de {month}",
    crossMonth: "Semana del {start} de {startMonth} al {end} de {endMonth}",
  },
  day: {
    today: "Hoy",
    tomorrow: "Mañana",
    yesterday: "Ayer",
    weekday: "{weekday} {day}",
  },
  news: {
    holiday: "Feriado",
    nonWorking: "Día no laborable",
    provisional: "provisorio",
    birthday: "Cumple años · {team}",
    anniversary_one: "Cumple {count} año en la empresa · {team}",
    anniversary_other: "Cumple {count} años en la empresa · {team}",
    wholeCompany: "Toda la empresa",
    hire: "Ingresa el {date} · {role} · {dept}",
    exit: "Último día · {role} · {dept}",
  },
};
