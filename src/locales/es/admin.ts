export default {
  meta: {
    title: "Administración",
    description: "Configuración de secciones, usuarios y permisos del espacio de trabajo.",
  },
  title: "ADMINISTRACIÓN",
  subtitle: "Accesos, permisos por módulo y plan del workspace.",
  modules: {
    home: "Inicio",
    onboarding: "Onboarding",
    payroll: "Nómina",
    records: "Legajos",
    documents: "Documentos",
    offboarding: "Offboarding",
    calendars: "Calendarios",
    analytics: "Analytics",
    surveys: "Encuestas",
    templates: "Plantillas",
    admin: "Administración",
    settings: "Ajustes",
  },
  permLevels: {
    view: "Ver",
    edit: "Editar",
    none: "Sin acceso",
  },
  card: {
    fullAccess: "Acceso completo",
    customPerms: "Permisos personalizados",
    external: "Externo",
    perms: "Permisos",
    remove: "Eliminar",
  },
  actions: {
    addAdmin: "Agregar administrador",
    addCollab: "Agregar colaborador con permisos",
    finishManaging: "Terminar de administrar",
    managePerms: "Administrar permisos",
    changePlan: "Cambiar plan",
  },
  sections: {
    currentAdmins: "Administradores actuales",
    peopleWithPerms: "Personas con permisos",
    planBilling: "Plan y facturación",
    externalAdmins: "Administradores externos",
  },
  planSummary:
    "Plan <b>{plan}</b>: {admins} de {max} administradores · {collabs} personas con permisos (líderes ilimitados).",
  planSummaryHint: "Cambiá de plan para sumar más administradores.",
  billing: {
    currentPlan: "Plan actual",
    perMonth: "{amount} por mes",
    seatsDetail: "{seats} colaboradores activos × {perSeat} · mín. {minimum}",
    nextCharge: "Próximo débito",
    nextChargeDetail: "{amount} · plan {plan}",
    chargeDay: "Se debita el día {day} de cada mes (alta: {since}).",
    paymentMethod: "Medio de pago",
    changeMethod: "Para cambiarlo, escribinos a opsbyhuma@gmail.com.",
    methodLabel: "{brand} terminada en {last4}",
    enterprise:
      "Tienen <b>{seats} colaboradores activos</b>: con más de 200 les conviene el plan <b>Empresas</b>, con precio por volumen.",
    enterpriseMailSubject: "Plan Empresas",
    enterpriseMailBody: "Hola, somos {seats} colaboradores y queremos conocer el plan Empresas.",
    talkToSales: "Hablar con ventas",
    scheduled:
      "El <b>{date}</b> tu plan pasa de <b>{from}</b> a <b>{to}</b>. Hasta entonces seguís usando {from}.",
    cancelChange: "Cancelar el cambio",
    recentCharges: "Últimos débitos",
    changeConcept: "Cambio {from} → {to} · diferencia proporcional",
  },
  external: {
    description:
      "Este usuario corresponde al equipo de HUMA y tiene permiso para acceder a la plataforma. Los administradores de la empresa no pueden editar ni modificar sus permisos.",
    badge: "Acceso completo · Protegido",
  },
  help: {
    title: "¿Tenés alguna duda?",
    subtitle: "Contactate con el equipo de HUMA.",
    email: "Correo electrónico",
  },
  permsDialog: {
    title: "Permisos por módulo",
    save: "Guardar permisos",
  },
  invite: {
    adminDescription:
      "Podés sumar administradores internos o externos usando su correo corporativo.",
    collabDescription: "Definí después qué puede ver o editar en cada módulo.",
    name: "Nombre y apellido",
    namePlaceholder: "Ej. Lucía Fernández",
    email: "Correo corporativo",
    emailPlaceholder: "lucia@empresa.com",
    role: "Puesto",
    rolePlaceholder: "Ej. HR Business Partner",
    send: "Enviar invitación",
    defaultAdminRole: "Administrador",
    defaultCollabRole: "Colaborador",
  },
  confirm: {
    title: "Vas a cambiar tu plan {from} por el plan {to}",
    includes: "{plan} incluye:",
    before: "antes: {value}",
    pricing:
      "Con tus <b>{seats} colaboradores activos</b>: {fromPrice} por mes en {from} → <b>{nextAmount} por mes</b> en {to}.",
    upCycle:
      "Tu mes en curso va del {start} al {next} y quedan <b>{daysLeft} de {totalDays} días</b>.",
    upCharge: "Si aceptás, hoy se debitarán de tu <b>{method}</b>:",
    upFormula: "({nextAmount} − {fromPrice}) × {daysLeft}/{totalDays} días",
    upAfter:
      "El cambio es inmediato. Desde el {next} se debitarán {nextAmount} por mes{local}, según los colaboradores activos de cada mes.",
    downApply:
      "Tu mes ya está pago, así que el cambio se aplica el <b>{date}</b>, en tu próximo débito. Hasta entonces seguís usando {plan}.",
    downCharge:
      "Hoy no se debita nada. Desde el {date} se debitarán <b>{amount} por mes</b> de tu {method}{local}.",
    overLimit:
      "Antes del {date} tenés que quedar dentro de los límites de {plan}: hoy hay {admins} administradores y {plan} permite hasta {max}.",
    acceptUp: "Acepto el débito de {amount} y el nuevo valor mensual.",
    acceptDown: "Acepto el cambio a {plan} desde el {date}.",
    payButton: "Aceptar y pagar {amount}",
    scheduleButton: "Programar cambio",
  },
  plans: {
    title: "Planes disponibles",
    description:
      "Precio por colaborador activo, con un mínimo por plan; acá ves cuánto pagarían hoy con {seats} colaboradores. Si subís de plan, hoy se debita la diferencia por los días que quedan del mes; si bajás, el cambio se aplica en el próximo débito.",
    perMonth: "/ mes",
    scheduledFrom: "Programado desde el {date}",
    current: "Plan actual",
    upgrade: "Subir a este plan",
    downgrade: "Bajar a este plan",
  },
  toasts: {
    planApplied: "Tu plan cambió a {plan}, como estaba programado.",
    planChanged: "Plan cambiado a {plan}",
    planChangedDesc: "Se debitaron {amount} de tu {method}.",
    changeScheduled: "Cambio a {plan} programado para el {date}",
    changeScheduledDesc: "Hasta entonces seguís con {plan}.",
    keepPlan: "Seguís con el plan {plan}",
    permsUpdated: "Permisos actualizados para {name}",
    adminLimit:
      "Tu plan {plan} permite hasta {max} administradores. Cambiá de plan para sumar más.",
    invalidInvite: "Completá nombre y un correo corporativo válido.",
    inviteSent: "Invitación enviada a {email}",
    accessRemoved: "{name} ya no tiene acceso",
  },
};
