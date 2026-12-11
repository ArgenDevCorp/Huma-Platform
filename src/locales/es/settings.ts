export default {
  meta: {
    title: "Ajustes",
    description: "Configuración de la empresa y de cada módulo en HUMA.",
  },
  title: "AJUSTES",
  nav: {
    label: "Secciones de ajustes",
    company: "Organización",
    modules: "Módulos",
  },
  groups: {
    company: {
      title: "Empresa",
      description:
        "Identidad, región, datos fiscales y contacto de la empresa. Solo propietarios y administradores pueden cambiarlos.",
    },
    structure: {
      title: "Estructura",
      description: "Áreas y sedes que se usan en las altas, en los legajos y en Selección.",
    },
    calendar: {
      title: "Calendario laboral",
      description:
        "Feriados, regiones y convenios: definen los días hábiles y los saldos de vacaciones.",
    },
    notifications: {
      title: "Avisos automáticos",
      description:
        "Mails que HUMA envía automáticamente en ciertas fechas: saludos, recordatorios y alertas a líderes.",
      descriptionPersonal:
        "Elegí si querés recibir un mail cuando un ingresante completa su preboarding.",
    },
    absences: {
      title: "Ausencias",
      description:
        "Tipos de ausencia, pedidos desde el portal (aprobaciones y delegaciones), cobertura mínima por área y fechas clave.",
    },
    onboarding: {
      title: "Onboarding",
      description:
        "Checklists de onboarding y offboarding de la empresa, kit de referente y check-ins de onboarding.",
      offboardingOnly: "Checklist de offboarding de la empresa.",
    },
    portal: {
      title: "Portal de empleados",
      description:
        "Qué datos muestra el directorio del portal y si el calendario muestra quién está ausente. Solo propietarios y administradores.",
    },
    surveys: {
      title: "Encuestas",
      description:
        "Encuestas automáticas del ciclo de vida: la del primer mes de cada ingreso y la de salida.",
    },
    recruiting: {
      title: "Selección",
      description:
        "Portal de empleos, postulaciones públicas, mails a candidatos, retención, motivos de rechazo, API y pedidos de datos.",
      inactive:
        "Selección no está activa en esta empresa y no quedan datos para gestionar. Cuando se active, la configurás desde acá.",
      loadError: "No pudimos cargar la configuración de Selección.",
    },
  },
  configure: "Configurar",
  configureModule: "Configurar {module}",
  onThisPage: "En esta página",
  retry: "Reintentar",
  checklistTemplate: {
    onboardingTitle: "Checklist de onboarding",
    onboardingDescription:
      "Fases y tareas con las que arranca el checklist de cada ingreso nuevo. Los días se cuentan desde la fecha de ingreso.",
    offboardingTitle: "Checklist de offboarding",
    offboardingDescription:
      "Fases y tareas con las que arranca el checklist de cada baja nueva. Los días se cuentan desde el último día.",
    default: "Plantilla predeterminada de HUMA",
    custom: "Plantilla de la empresa",
    onlyNew:
      "Los cambios se aplican a los checklists nuevos; los que ya empezaron no se modifican.",
    loading: "Cargando la plantilla…",
    loadError: "No pudimos cargar la plantilla.",
    retry: "Reintentar",
    phaseTitle: "Fase",
    phaseSubtitle: "Descripción",
    phaseUp: "Subir la fase {name}",
    phaseDown: "Bajar la fase {name}",
    phaseDelete: "Eliminar la fase {name}",
    noSteps: "Esta fase no tiene tareas.",
    stepTitle: "Tarea",
    owner: "Responsable",
    offset: "Día",
    offsetValue: "Día {day}",
    offsetOnboarding:
      "Día: 0 es la fecha de ingreso; un número negativo es antes (por ejemplo, -3 = tres días antes) y uno positivo, después.",
    offsetOffboarding:
      "Día: 0 es el último día; un número negativo es antes (por ejemplo, -14 = dos semanas antes) y uno positivo, después.",
    buddy: "Referente",
    stepUp: "Subir la tarea {name}",
    stepDown: "Bajar la tarea {name}",
    stepDelete: "Eliminar la tarea {name}",
    addStep: "Agregar tarea",
    addPhase: "Agregar fase",
    save: "Guardar cambios",
    discard: "Descartar cambios",
    reset: "Restaurar la predeterminada",
    summary: "{phases} fases · {steps} tareas",
    saved: "Guardaste la plantilla. Se usa en los checklists nuevos.",
    stale: "Alguien más cambió la plantilla. Cargamos la versión actual.",
    resetTitle: "¿Volver a la plantilla predeterminada?",
    resetBody:
      "Se borra la plantilla de la empresa y los checklists nuevos vuelven a usar la de HUMA. Los checklists que ya empezaron no cambian.",
    resetCancel: "Cancelar",
    resetConfirm: "Restaurar",
    resetDone: "Volviste a la plantilla predeterminada.",
    errors: {
      noPhases: "La plantilla necesita al menos una fase.",
      tooManyPhases: "La plantilla puede tener hasta 20 fases.",
      phaseTitle: "Cada fase necesita un nombre (hasta 120 caracteres).",
      phaseSubtitle: "La descripción de una fase puede tener hasta 200 caracteres.",
      phaseId: "Hay fases repetidas. Recargá la página.",
      tooManySteps: "Cada fase puede tener hasta 50 tareas y la plantilla, hasta 200.",
      stepTitle: "Cada tarea necesita un nombre (hasta 200 caracteres).",
      stepOwner: "Cada tarea necesita un responsable (hasta 120 caracteres).",
      stepOffset: "El día de cada tarea tiene que ser un número entero entre -365 y 730.",
      stepId: "Hay tareas repetidas. Recargá la página.",
      automation: "Hay una automatización inválida. Recargá la página.",
      assignee: "Solo las tareas de onboarding pueden asignarse al referente.",
    },
  },
  readOnly: {
    absences: "Solo lectura: para cambiar estos ajustes necesitás permiso de edición en Ausencias.",
    onboarding:
      "Solo lectura: para cambiar estos ajustes necesitás permiso de edición en Onboarding.",
    offboarding:
      "Solo lectura: para cambiar este checklist necesitás permiso de edición en Offboarding.",
    holidays:
      "Solo lectura: para cambiar los feriados necesitás permiso de edición en Calendarios o en Ausencias.",
    surveys: "Solo lectura: para cambiar estos ajustes necesitás permiso de edición en Encuestas.",
  },
  menuItems: {
    people: "Personas",
    recruiting: "Selección",
    orgChart: "Organigrama",
    payslips: "Recibos",
    overview: "Inicio",
    onboarding: "Onboarding",
    payroll: "Nómina",
    records: "Legajos",
    documents: "Documentos",
    offboarding: "Offboarding",
    calendar: "Calendarios",
    analytics: "Analytics",
    surveys: "Encuestas",
    news: "Novedades",
    templates: "Plantillas",
    absences: "Ausencias",
    admin: "Administración",
    settings: "Ajustes",
  },
  appearance: {
    title: "Apariencia",
    light: "Modo claro",
    dark: "Modo oscuro",
    lightDescription: "Fondos claros y colores HUMA.",
    darkDescription: "Violetas oscuros y grises cálidos.",
  },
  language: {
    title: "Idioma",
    es: "Español",
    en: "English",
  },
  menu: {
    title: "Personalizar menú",
    description:
      "Arrastrá los ítems para reordenar el menú lateral y usá el interruptor para mostrar u ocultar cada sección.",
    enableSection: "Activar sección",
    disableSection: "Desactivar sección",
    restoreOrder: "Restaurar orden",
  },
  company: {
    title: "Nombre de la empresa",
    placeholder: "Ej: HUMA",
    hint: "Se usa como iniciales si no cargás un logo del workspace.",
  },
  logos: {
    title: "Logos",
    upload: "Subir logo",
    remove: "Eliminar logo",
    tooLarge: "El logo supera 1 MB. Elegí una imagen más liviana.",
    workspaceLabel: "Logo del espacio de trabajo",
    workspaceDescription:
      "Este logo se mostrará en la esquina superior izquierda de tu espacio de trabajo en HUMA. Si no agregás uno, mostraremos automáticamente las iniciales de tu empresa. Subí una imagen PNG (preferentemente con fondo transparente), de aproximadamente 80 × 80 px y un tamaño máximo de 1 MB.",
    institutionalLabel: "Logo institucional de la empresa",
    institutionalDescription:
      "Este logo será utilizado en documentos oficiales y exportaciones generadas desde HUMA, como reportes, resúmenes inteligentes y archivos PDF. Recomendamos subir una imagen PNG con fondo transparente de aproximadamente 260 × 80 px y un tamaño máximo de 1 MB.",
  },
  sections: {
    company: "Empresa",
    companyDescription:
      "Datos de la empresa que ven todos los miembros. Solo propietarios y administradores pueden cambiarlos.",
    structure: "Estructura",
    structureDescription: "Áreas y sedes que se usan en las altas y en los legajos.",
    automations: "Mails automáticos",
    automationsDescription: "Cada mail se activa por separado y todos empiezan desactivados.",
  },
  companyData: {
    identityTitle: "Identidad",
    displayName: "Nombre visible",
    displayNameHint: "Se muestra en el menú y en los mails. Si lo dejás vacío se usa {name}.",
    logo: "Logo",
    logoHint: "PNG, JPG o WEBP de hasta 512 KB. Se muestra en el menú y en los mails.",
    logoUpload: "Subir logo",
    logoUploading: "Subiendo…",
    logoUploaded: "Logo actualizado.",
    logoAlt: "Logo de la empresa",
    regionTitle: "Región e idioma",
    timezone: "Zona horaria",
    timezoneHint: 'Define el "hoy" de la empresa (vencimientos, cumpleaños, calendarios).',
    defaultLocale: "Idioma por defecto",
    defaultLocaleHint: "Idioma de los mails y de las personas que todavía no eligieron uno.",
    fiscalTitle: "Datos fiscales y contacto",
    legalName: "Razón social",
    taxId: "CUIT",
    taxIdPlaceholder: "20-12345678-9",
    taxIdInvalid: "El CUIT no es válido.",
    country: "País",
    countryNone: "Sin definir",
    replyToEmail: "Mail de RR.HH. para respuestas",
    replyToEmailHint: "Las respuestas a los mails que envía HUMA llegan a esta casilla.",
    emailInvalid: "El mail no es válido.",
    save: "Guardar cambios",
    saving: "Guardando…",
    saved: "Datos de la empresa guardados.",
    loadError: "No pudimos cargar los datos de la empresa.",
  },
  structure: {
    departments: "Áreas",
    locations: "Sedes",
    newDepartment: "Nueva área",
    newLocation: "Nueva sede",
    departmentName: "Nombre del área",
    country: "País",
    city: "Ciudad",
    add: "Agregar",
    rename: "Renombrar",
    save: "Guardar",
    cancel: "Cancelar",
    archive: "Archivar",
    unarchive: "Desarchivar",
    archived: "Archivada",
    showArchived: "Mostrar archivadas",
    emptyDepartments: "Todavía no hay áreas.",
    emptyLocations: "Todavía no hay sedes.",
    readOnly: "Necesitás permiso de edición en Nómina para cambiar áreas y sedes.",
    created: "Guardado.",
    archivedToast: "Archivada. Ya no aparece en los selectores.",
    unarchivedToast: "Desarchivada.",
    loadError: "No pudimos cargar las áreas y sedes.",
  },
  onboardingTaskMail: {
    title: "Seguimiento de tareas",
    description:
      "Aviso por mail a la persona responsable cuando se le asigna una tarea del checklist. La tarea le aparece en «Mis pendientes» de su portal, con o sin este aviso.",
  },
  automations: {
    onlyAdmins: "Solo owners y admins pueden activarlo o desactivarlo.",
    loading: "Cargando…",
    loadError: "No pudimos cargar los mails automáticos.",
    saved: "Cambios guardados.",
    template: "Plantilla",
    templateNone: "Elegí una plantilla",
    templateRequired: "Elegí una plantilla antes de activarlo.",
    catalogOption: "{name} (catálogo HUMA)",
    hour: "Hora de envío ({timezone})",
    days: "Días después del envío",
    daysAhead: "Días de anticipación",
    daysInvalid: "Ingresá un número entre {min} y {max}.",
    types: {
      birthday: {
        title: "Saludo de cumpleaños",
        description: "Se envía a la persona el día de su cumpleaños, a la hora elegida.",
      },
      anniversary: {
        title: "Aniversario en la empresa",
        description: "Se envía cada año en la fecha de ingreso, desde el primer aniversario.",
      },
      first_month: {
        title: "Primer mes",
        description: "Se envía cuando la persona cumple un mes desde su ingreso.",
      },
      document_reminder: {
        title: "Recordatorio de firma",
        description:
          "Recuerda por mail los documentos pendientes de firma después de los días elegidos.",
      },
      preboarding_submitted_hr: {
        title: "Aviso de preboarding a RR.HH.",
        description:
          "Cuando un ingresante completa su preboarding, avisa por mail a los miembros con acceso a Onboarding que activen el aviso más abajo.",
      },
      onboarding_buddy_reminder: {
        title: "Recordatorio al referente",
        description:
          "Manda al referente de cada ingreso un resumen de sus tareas del checklist vencidas o que vencen en los próximos días. Como mucho un mail por día; se corta cuando termina el onboarding.",
      },
      onboarding_task_assigned: {
        title: "Aviso de tareas de onboarding asignadas",
        description:
          "Cuando en un checklist de onboarding elegís a una persona como responsable de una tarea, le llega un mail a su mail laboral con la tarea y el link a «Mis pendientes» de su portal (solo si tiene acceso al portal). Un mail por asignación: guardar sin cambios no repite el aviso, pero si la tarea vuelve a esa persona después de pasar por otra, se avisa de nuevo. Las tareas del referente ya van en sus mails, y las de un área no se avisan por mail: las ven en el portal las personas del área.",
      },
    },
    subscription: {
      title: "Avisarme cuando llega un preboarding",
      description:
        "Te mandamos un mail cuando un ingresante completa su preboarding. Solo llega si un administrador activó el aviso para la empresa.",
    },
    errors: {
      unauthenticated: "Tu sesión venció. Volvé a ingresar.",
      forbidden: "No tenés permiso para cambiar esto.",
      not_found: "La plantilla ya no existe.",
      invalid: "Revisá los datos e intentá de nuevo.",
      invalid_transition: "No se pudo guardar. Intentá de nuevo.",
      stale_version: "No se pudo guardar. Intentá de nuevo.",
      duplicate_email: "No se pudo guardar. Intentá de nuevo.",
      duplicate_document: "No se pudo guardar. Intentá de nuevo.",
      failed: "No se pudo guardar. Intentá de nuevo.",
      encryption_unavailable: "No se pudo guardar. Intentá de nuevo.",
    },
  },
  emailSandbox: {
    title: "Modo prueba de mails",
    description:
      "Para empresas de prueba con personas ficticias: los mails no se envían y no consumen el cupo diario.",
    enabled: "Simular los mails de esta empresa",
    explanation:
      'Con el modo prueba activo, HUMA arma cada mail (invitaciones, preboarding, firmas, referentes, alertas, encuestas y plantillas) pero no lo envía: queda en el historial de envíos como "Simulado" para que puedas revisarlo, y no cuenta para el límite diario. Los enlaces y códigos se reemplazan por un ejemplo. Solo se entregan los mails a las direcciones o dominios de la lista de abajo. El mail de recuperación de contraseña no pasa por acá.',
    allowlist: "Direcciones o dominios que sí reciben mails",
    allowlistHint: "Uno por línea. Un dominio (ej.: humateams.com) incluye todas sus casillas.",
    saveAllowlist: "Guardar lista",
    saved: "Modo prueba actualizado.",
    saveError: "No se pudo guardar. Intentá de nuevo.",
    loadError: "No se pudo cargar la configuración.",
    invalidAllowlist: "Revisá la lista: cada línea tiene que ser un mail o un dominio (máximo 20).",
    simulated: "Simulado",
    viewCopy: "Ver",
    copyDescription: "Copia del mail que se habría enviado (enlaces y códigos de ejemplo).",
    copyMissing: "La copia ya no está disponible.",
  },
};
