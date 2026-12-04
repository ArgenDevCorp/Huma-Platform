// Humi: asistente de respuestas automáticas dentro de HUMA. Primero ofrece las secciones,
// después las tareas de cada una con su paso a paso; con "Otro" interpreta la pregunta por
// palabras clave (todo en el navegador) y, si no entiende, deriva a soporte.

// Es el mismo contacto que muestra Administración ("¿Tenés alguna duda?").
export const SUPPORT_EMAIL = "opsbyhuma@gmail.com";

export type HumiLink = { label: string; to: string };
export type HumiChoice =
  | { kind: "section"; id: string; label: string }
  | { kind: "task"; section: string; id: string; label: string }
  | { kind: "other"; label: string }
  | { kind: "menu"; label: string };
export type HumiReply = {
  text: string;
  steps?: string[];
  links?: HumiLink[];
  choices?: HumiChoice[];
  support?: boolean;
};
/** Datos en vivo para responder preguntas como "¿cuántas personas hay?". */
export type HumiContext = { active: number; upcoming: number; leaving: number; exits: number };

type GuideTask = { id: string; title: string; keys: string[]; steps: string[]; tip?: string };
type GuideSection = {
  id: string;
  label: string;
  to: string;
  intro: string;
  keys: string[];
  tasks: GuideTask[];
};

/** Altas: el mismo asistente se abre desde Nómina y desde Legajos. */
const HIRE_STEPS = [
  'Entrá a Nómina y tocá "Agregar nuevo colaborador" (o, en Legajos, "Crear nuevo legajo").',
  'Completá los 5 pasos: Datos laborales, Datos personales, Contacto de emergencia, Documentación y Revisión. Avanzás con "Siguiente".',
  'Si querés que la persona cargue sus propios datos, marcá "Que el colaborador complete sus datos personales" y le mandás el link de pre-boarding.',
  'En Revisión dejá tildado "Iniciar onboarding al guardar" si ya querés arrancar su checklist.',
  'Tocá "Dar de alta colaborador". Si te falta información, usá "Guardar borrador": queda en "Altas en borrador" en Nómina y Legajos para retomarla.',
];

export const GUIDE: GuideSection[] = [
  {
    id: "start",
    label: "Primeros pasos",
    to: "/dashboard",
    intro: "Te cuento cómo moverte por HUMA.",
    keys: [
      "moverme",
      "navegar",
      "menu",
      "inicio",
      "empezar",
      "primeros pasos",
      "donde esta",
      "como llego",
      "como entro",
      "secciones",
    ],
    tasks: [
      {
        id: "navigate",
        title: "Moverme por HUMA",
        keys: [
          "moverme",
          "navegar",
          "menu",
          "secciones",
          "como llego",
          "como entro",
          "donde esta",
          "ir a",
        ],
        steps: [
          "Usá el menú de la izquierda: cada ítem es una sección (Resumen, Onboarding, Nómina, Legajos, etc.). La que estás viendo queda resaltada en lima.",
          "Resumen es tu página de inicio: ahí ves los números clave y accesos rápidos a todos los módulos.",
          "Desde casi cualquier tabla podés tocar el nombre de una persona para ir directo a su legajo.",
          "Y si no sabés dónde está algo, preguntame: te llevo con un botón. 😉",
        ],
        tip: "Podés reordenar u ocultar secciones del menú desde Ajustes → Personalizar menú.",
      },
      {
        id: "notifications",
        title: "Ver mis avisos",
        keys: ["notificacion", "notificaciones", "campana", "avisos", "alertas"],
        steps: [
          "Tocá la campana arriba a la derecha.",
          "Ahí aparecen tareas de onboarding pendientes, documentos firmados, ingresos y bajas.",
          "Tocá un aviso para ir directo a donde tenés que actuar.",
        ],
      },
      {
        id: "logout",
        title: "Cerrar sesión",
        keys: ["cerrar sesion", "salir", "logout", "desloguear"],
        steps: ['Tocá "Salir" arriba a la derecha, al lado de la campana.'],
      },
    ],
  },
  {
    id: "overview",
    label: "Inicio",
    to: "/dashboard",
    intro: "Inicio te cuenta las novedades de la semana de tu equipo.",
    keys: ["resumen", "inicio", "home", "dashboard", "panel principal", "novedades", "semana"],
    tasks: [
      {
        id: "read",
        title: "Entender el Inicio",
        keys: [
          "resumen",
          "inicio",
          "panel principal",
          "novedades de la semana",
          "que muestra el inicio",
        ],
        steps: [
          "Arriba te saluda por tu nombre y te cuenta cuántas novedades hay esta semana.",
          "A la izquierda, lo que hay que gestionar: próximos ingresos (quienes están por arrancar su onboarding) y las bajas planificadas para la semana.",
          "A la derecha, los cumpleaños, los aniversarios en la empresa y los eventos de la semana.",
          "Tocá cualquier novedad para ir directo: al calendario, al legajo de la persona, a su onboarding o a su baja.",
        ],
      },
    ],
  },
  {
    id: "onboarding",
    label: "Onboarding",
    to: "/dashboard/onboarding",
    intro: "En Onboarding acompañás cada incorporación con un checklist por fases.",
    keys: ["onboarding", "incorporacion", "ingreso", "ingresante", "bienvenida"],
    tasks: [
      {
        id: "hire",
        title: "Dar de alta a una persona",
        keys: [
          "alta",
          "dar de alta",
          "nuevo colaborador",
          "nueva persona",
          "agregar colaborador",
          "agregar empleado",
          "contratar",
          "nuevo ingreso",
          "cargar empleado",
          "sumar a alguien",
        ],
        steps: HIRE_STEPS,
      },
      {
        id: "follow",
        title: "Seguir el onboarding de alguien",
        keys: [
          "seguir onboarding",
          "avance",
          "checklist",
          "tareas pendientes",
          "marcar tarea",
          "completar tarea",
          "progreso",
        ],
        steps: [
          "Entrá a Onboarding.",
          'En "Colaboradores en proceso de onboarding" elegí a la persona: ves su "Próxima acción".',
          'Abajo está su "Checklist de incorporación" por fases. Tildá cada tarea cuando esté hecha.',
          "Las tareas que quedan pendientes también te aparecen en la campana de avisos.",
        ],
      },
      {
        id: "edit-checklist",
        title: "Agregar o editar tareas y fases",
        keys: [
          "nueva tarea",
          "nueva fase",
          "editar tarea",
          "editar fase",
          "personalizar checklist",
          "eliminar tarea",
          "fase",
        ],
        steps: [
          'En Onboarding, bajá hasta "Checklist de incorporación".',
          'Tocá "Nueva tarea" y completá nombre, área responsable, persona responsable (opcional) y fecha límite.',
          'Con "Nueva fase" creás una etapa nueva; ponele nombre y tocá "Crear".',
          'En cada tarea o fase tenés "Editar", las flechas para subirla o bajarla, "Ocultar" y el tacho para eliminarla.',
        ],
      },
      {
        id: "preboarding",
        title: "Mandar el link de pre-boarding",
        keys: [
          "preboarding",
          "pre boarding",
          "link de pre",
          "link",
          "antes de ingresar",
          "que cargue sus datos",
          "documentacion del ingresante",
        ],
        steps: [
          'Entrá a Onboarding y elegí a la persona en "Colaboradores en proceso de onboarding".',
          'Tocá "Link de pre-boarding": el link se genera y se copia solo.',
          "Pegáselo por mail o WhatsApp.",
          "La persona completa sus datos y sube su documentación antes del primer día; todo queda guardado en su legajo.",
        ],
      },
      {
        id: "start-upcoming",
        title: "Iniciar el onboarding de un próximo ingreso",
        keys: ["iniciar onboarding", "proximo ingreso", "proximos ingresos", "arrancar onboarding"],
        steps: [
          'Entrá a Nómina y abrí la pestaña "Próximos ingresos".',
          'En la fila de la persona tocá "Iniciar onboarding" y confirmá.',
          "Desde ese momento aparece en Onboarding con su checklist.",
        ],
      },
    ],
  },
  {
    id: "payroll",
    label: "Nómina",
    to: "/dashboard/payroll",
    intro:
      "En Nómina está la lista de todas las personas: actuales, próximos ingresos, bajas e historial.",
    keys: ["nomina", "colaboradores", "empleados", "lista", "personal", "equipo"],
    tasks: [
      {
        id: "search",
        title: "Buscar y filtrar colaboradores",
        keys: [
          "buscar",
          "filtrar",
          "encontrar",
          "filtro",
          "lista de empleados",
          "ver colaboradores",
        ],
        steps: [
          'Entrá a Nómina y elegí la pestaña: "Colaboradores actuales", "Próximos ingresos", "Bajas" o "Historial de empleados".',
          'Escribí en "Buscar colaboradores…" (busca en todos los campos).',
          'Usá los filtros de Área, Puesto, País y Modalidad. "Limpiar filtros" los borra.',
          "Tocá el título de una columna para ordenar, y el nombre de una persona para abrir su legajo.",
        ],
      },
      {
        id: "hire",
        title: "Agregar un colaborador",
        keys: ["agregar", "alta", "nuevo colaborador"],
        steps: HIRE_STEPS,
      },
      {
        id: "offboard",
        title: "Dar de baja a alguien",
        keys: [
          "baja",
          "dar de baja",
          "desvincular",
          "despido",
          "renuncia",
          "egreso",
          "se va",
          "desvinculacion",
        ],
        steps: [
          'Entrá a Nómina, pestaña "Colaboradores actuales", y buscá a la persona.',
          'En su fila tocá "Dar de baja".',
          "Completá fecha de egreso, tipo de baja, motivo, mail personal y si es recontratable.",
          'Confirmá: queda "En proceso de baja" y su checklist de salida aparece en Offboarding.',
        ],
      },
      {
        id: "cancel-exit",
        title: "Cancelar una baja",
        keys: ["cancelar baja", "anular baja", "deshacer baja", "frenar baja"],
        steps: [
          'Entrá a Nómina y buscá a la persona (figura "En proceso de baja").',
          'Tocá "Cancelar baja" y confirmá.',
          "Vuelve a estar activa. También podés hacerlo desde Offboarding.",
        ],
      },
      {
        id: "reactivate",
        title: "Reactivar a alguien que se fue",
        keys: ["reactivar", "volver a contratar", "recontratar", "reincorporar", "vuelve"],
        steps: [
          'Entrá a Nómina y abrí la pestaña "Bajas".',
          'En la fila de la persona tocá "Reactivar" y confirmá.',
          'Vuelve a "Colaboradores actuales".',
        ],
      },
      {
        id: "csv",
        title: "Descargar la nómina en CSV",
        keys: ["csv", "exportar", "excel", "descargar nomina", "descargar lista", "planilla"],
        steps: [
          "Entrá a Nómina y aplicá los filtros que quieras (la descarga los respeta).",
          'Tocá "Descargar CSV". Se abre bien en Excel o Google Sheets.',
        ],
      },
    ],
  },
  {
    id: "records",
    label: "Legajos",
    to: "/dashboard/records",
    intro: "En Legajos está la ficha y la documentación de cada persona.",
    keys: ["legajo", "legajos", "ficha", "carpeta", "archivo", "documentacion personal"],
    tasks: [
      {
        id: "view",
        title: "Ver el legajo de una persona",
        keys: ["ver legajo", "ficha", "datos personales", "contacto de emergencia", "abrir legajo"],
        steps: [
          "Entrá a Legajos y buscá por nombre, número de legajo o área (o filtrá por Área, Año de ingreso y País).",
          'En la fila tocá "Ver".',
          'Se despliegan sus datos personales, el contacto de emergencia y el "Gestor documental" con sus carpetas.',
        ],
      },
      {
        id: "upload",
        title: "Cargar un documento",
        keys: [
          "cargar",
          "subir",
          "adjuntar",
          "cargar archivo",
          "subir documento",
          "dni",
          "contrato",
          "recibo",
          "certificado",
        ],
        steps: [
          'Entrá a Legajos y, en la fila de la persona, tocá "Cargar archivo".',
          "Elegí el archivo (PDF, imagen o documento) y ponele un nombre.",
          'Elegí la carpeta del legajo y tocá "Continuar" / "Cargar en el legajo".',
        ],
        tip: "Los archivos quedan guardados en este navegador.",
      },
      {
        id: "folder",
        title: "Crear una carpeta",
        keys: ["carpeta", "crear carpeta", "nueva carpeta", "ordenar documentos"],
        steps: [
          'En Legajos tocá "Ver" en la persona.',
          'En "Gestor documental" tocá "Crear carpeta".',
          'Escribí el nombre (por ejemplo "Certificaciones") y confirmá.',
        ],
      },
      {
        id: "files",
        title: "Ver o descargar documentos",
        keys: ["ver documento", "descargar documento", "abrir archivo", "bajar archivo"],
        steps: [
          'En Legajos tocá "Ver" en la persona y abrí el "Gestor documental".',
          'En cada documento usá "Ver" para abrirlo o "Descargar" para bajarlo.',
        ],
      },
      {
        id: "sheet",
        title: "Descargar la ficha completa",
        keys: ["descargar ficha", "descargar legajo", "imprimir legajo", "pdf del legajo"],
        steps: [
          'En Legajos, en la fila de la persona, tocá "Descargar".',
          "Se baja una ficha con sus datos y la lista de documentos. Para pasarla a PDF, abrila y usá Imprimir → Guardar como PDF.",
        ],
      },
    ],
  },
  {
    id: "documents",
    label: "Documentos",
    to: "/dashboard/documents",
    intro: "En Documentos mandás documentos a firmar y seguís su estado.",
    keys: ["documento", "documentos", "firma", "firmar", "firmas"],
    tasks: [
      {
        id: "send",
        title: "Enviar un documento a firmar",
        keys: [
          "enviar a firmar",
          "firma",
          "firmar",
          "nuevo documento",
          "mandar documento",
          "subir pdf",
        ],
        steps: [
          'Entrá a Documentos y tocá "Nuevo documento".',
          'Tocá "Subir PDF" y revisá el nombre del documento.',
          'Elegí la "Categoría del Legajo": cuando se firme se archiva en esa carpeta.',
          "Buscá y elegí los destinatarios (pueden ser varios).",
          'Si querés, poné fecha de vencimiento y un mensaje, y tocá "Enviar a firmar".',
        ],
      },
      {
        id: "track",
        title: "Seguir las firmas pendientes",
        keys: ["pendientes", "estado", "seguimiento", "firmados", "vencido", "quien firmo"],
        steps: [
          "Entrá a Documentos: arriba ves el total, pendientes, firmados y vencidos.",
          'Usá las pestañas "Pendientes" y "Firmados", el buscador y el filtro por tipo.',
        ],
      },
      {
        id: "remind",
        title: "Mandar un recordatorio",
        keys: ["recordatorio", "reenviar", "recordar", "insistir"],
        steps: [
          'En Documentos, pestaña "Pendientes", buscá el documento.',
          'Tocá "Reenviar": queda registrado el día del recordatorio.',
        ],
      },
      {
        id: "signed",
        title: "Marcar como firmado o cancelar",
        keys: ["marcar firmado", "ya firmo", "cancelar documento", "anular envio"],
        steps: [
          "En Documentos, buscá el documento pendiente.",
          '"Marcar firmado" lo pasa a Firmados y lo archiva solo en el legajo de la persona.',
          '"Cancelar" anula el envío.',
        ],
      },
    ],
  },
  {
    id: "offboarding",
    label: "Offboarding",
    to: "/dashboard/offboarding",
    intro: "En Offboarding acompañás las salidas con un checklist por fases.",
    keys: ["offboarding", "salida", "salidas", "egreso", "bajas en curso"],
    tasks: [
      {
        id: "start",
        title: "Iniciar una baja",
        keys: ["iniciar baja", "dar de baja", "desvincular", "renuncia"],
        steps: [
          'Las bajas se inician desde Nómina: en la fila de la persona tocá "Dar de baja".',
          "Completá fecha, tipo, motivo y si es recontratable, y confirmá.",
          "La persona aparece en Offboarding con su checklist de salida.",
        ],
      },
      {
        id: "follow",
        title: "Seguir una baja",
        keys: [
          "seguir baja",
          "checklist de salida",
          "tareas de salida",
          "marcar tarea",
          "bajas en curso",
        ],
        steps: [
          "Entrá a Offboarding.",
          'En "Colaboradores en proceso de offboarding" elegí a la persona y mirá su "Próxima acción".',
          'En el "Checklist de offboarding" tildá cada tarea cuando esté hecha.',
        ],
      },
      {
        id: "edit-checklist",
        title: "Editar tareas y fases",
        keys: [
          "nueva tarea",
          "nueva fase",
          "asignar tarea",
          "editar tarea",
          "editar fase",
          "eliminar tarea",
        ],
        steps: [
          'En Offboarding, bajá hasta "Checklist de offboarding".',
          '"Nueva tarea": elegí la fase, nombre, área responsable y fecha límite.',
          '"Nueva fase": nombre y descripción opcional, y "Crear fase".',
          'En cada tarea tenés "Asignar", "Editar", ocultar, flechas para reordenar y eliminar.',
        ],
      },
      {
        id: "cancel",
        title: "Cancelar una baja",
        keys: ["cancelar baja", "anular baja", "se queda"],
        steps: [
          "En Offboarding elegí a la persona.",
          'Tocá "Cancelar baja" y confirmá con "Sí, cancelar baja". Vuelve a estar activa.',
        ],
      },
    ],
  },
  {
    id: "calendar",
    label: "Calendarios",
    to: "/dashboard/calendar",
    intro:
      "En Calendarios ves cumpleaños, aniversarios, ingresos, egresos y eventos de la empresa.",
    keys: ["calendario", "calendarios", "evento", "eventos", "agenda", "fecha"],
    tasks: [
      {
        id: "browse",
        title: "Ver los eventos del mes",
        keys: [
          "ver calendario",
          "cumpleanos",
          "aniversario",
          "proximos eventos",
          "este mes",
          "feriado",
        ],
        steps: [
          'Entrá a Calendarios. Cambiá de mes con las flechas o el selector; "Hoy" te vuelve al día actual.',
          "Usá las categorías (Cumpleaños, Aniversario, Ingresos, Egreso, Evento de la empresa…) para mostrar u ocultar tipos de evento.",
          'A la derecha tenés "Próximos eventos" y "Eventos del mes".',
        ],
      },
      {
        id: "add",
        title: "Agregar un evento",
        keys: ["agregar evento", "nuevo evento", "crear evento", "reunion", "agendar"],
        steps: [
          'Tocá "Agregar evento" (o directamente un día del calendario).',
          "Completá título, duración, tipo y, si querés, el equipo.",
          'Tocá "Guardar".',
        ],
      },
      {
        id: "edit",
        title: "Editar o borrar un evento",
        keys: ["editar evento", "borrar evento", "eliminar evento", "mover evento"],
        steps: [
          "Tocá el evento en el calendario.",
          'Cambiá lo que necesites y tocá "Guardar", o "Eliminar" para borrarlo.',
        ],
      },
      {
        id: "greet",
        title: "Mandar un saludo",
        keys: ["saludo", "felicitar", "saludar", "bienvenida", "despedida"],
        steps: [
          "Tocá un cumpleaños, aniversario, ingreso o egreso en el calendario.",
          'Usá "Enviar saludo", "Enviar bienvenida" o "Enviar despedida": se abre Gmail con el mail escrito.',
        ],
      },
    ],
  },
  {
    id: "analytics",
    label: "Analytics",
    to: "/dashboard/analytics",
    intro: "En Analytics tenés los indicadores de tu equipo, calculados con los datos de Nómina.",
    keys: ["analytics", "metricas", "indicadores", "kpi", "reporte", "estadisticas", "graficos"],
    tasks: [
      {
        id: "read",
        title: "Leer los indicadores",
        keys: [
          "indicadores",
          "rotacion",
          "turnover",
          "antiguedad",
          "kpi",
          "metricas",
          "que significa",
        ],
        steps: [
          "Arriba hay 8 indicadores: nómina, ingresos, bajas, rotación, variación neta, antigüedad, tiempo hasta la baja y finalización de onboarding.",
          "Cada uno muestra la variación contra el período o mes anterior y contra el año anterior.",
          "Más abajo, gráficos de rotación, salidas, ingresos y composición del equipo (área, país, edad, género, modalidad).",
        ],
      },
      {
        id: "filter",
        title: "Filtrar por período o área",
        keys: ["filtrar", "periodo", "mes", "ano", "area", "desde", "hasta"],
        steps: [
          "Elegí Mes y Año arriba para fijar el período.",
          'Si querés afinarlo, usá "Desde" y "Hasta".',
          "Con Área ves todo solo para ese equipo.",
        ],
      },
      {
        id: "download",
        title: "Descargar el resumen",
        keys: ["descargar", "exportar", "pdf", "csv", "reporte", "resumen completo"],
        steps: [
          "Aplicá los filtros que quieras.",
          'Tocá "Descargar resumen completo".',
          'Elegí PDF (la página con todos los gráficos) o CSV (indicadores y tablas) y tocá "Descargar".',
        ],
      },
    ],
  },
  {
    id: "surveys",
    label: "Encuestas",
    to: "/dashboard/surveys",
    intro: "En Encuestas lanzás encuestas a tu equipo y seguís sus resultados.",
    keys: ["encuesta", "encuestas", "clima", "enps", "pulso", "feedback"],
    tasks: [
      {
        id: "launch",
        title: "Lanzar una encuesta",
        keys: [
          "lanzar",
          "lanzo",
          "lanzar una",
          "enviar encuesta",
          "mandar encuesta",
          "utilizar",
          "clima",
          "pulso",
        ],
        steps: [
          "Entrá a Encuestas y buscá la plantilla que quieras usar.",
          'Tocá "Utilizar".',
          "Poné el nombre de esta edición, elegí destinatarios (toda la empresa o un área) y la fecha de cierre.",
          'Tocá "Lanzar encuesta". Queda en "En curso".',
        ],
      },
      {
        id: "create",
        title: "Crear una encuesta propia",
        keys: [
          "crear encuesta",
          "nueva encuesta",
          "preguntas",
          "armar encuesta",
          "editar encuesta",
        ],
        steps: [
          'En Encuestas tocá "Crear nueva encuesta" (o "Editar" en una existente).',
          "Completá nombre, categoría y descripción.",
          'Agregá las preguntas y tocá "Guardar cambios".',
        ],
      },
      {
        id: "close",
        title: "Seguir o cerrar una encuesta",
        keys: ["cerrar encuesta", "en curso", "finalizadas", "terminar encuesta"],
        steps: [
          'En Encuestas mirá la lista "En curso".',
          'Tocá "Cerrar encuesta" para terminarla antes de la fecha. Pasa a "Finalizadas".',
        ],
      },
      {
        id: "results",
        title: "Ver resultados",
        keys: ["resultados", "respuestas", "insights", "participacion"],
        steps: [
          'En Encuestas tocá "Ver" en una encuesta, o mirá la sección de resultados.',
          "Ves participación por área, indicadores, evolución y un plan de acción sugerido.",
        ],
        tip: "Por ahora los resultados de clima son datos de ejemplo.",
      },
    ],
  },
  {
    id: "templates",
    label: "Plantillas",
    to: "/dashboard/templates",
    intro: "En Plantillas tenés mails listos para usar con datos que se completan solos.",
    keys: ["plantilla", "plantillas", "mail", "mails", "correo", "email", "comunicado"],
    tasks: [
      {
        id: "use",
        title: "Mandar un mail con una plantilla",
        keys: ["usar plantilla", "utilizar", "mandar mail", "enviar mail", "gmail", "comunicado"],
        steps: [
          'Entrá a Plantillas y tocá "Utilizar" en la que quieras.',
          "Elegí el colaborador (y la fecha, si la plantilla la pide). Las variables se completan con sus datos.",
          'Tocá "Abrir en Gmail" para mandarlo, o "Copiar texto" para pegarlo donde quieras.',
        ],
      },
      {
        id: "create",
        title: "Crear una plantilla",
        keys: ["crear plantilla", "nueva plantilla", "variables", "modelo"],
        steps: [
          'En Plantillas tocá "+ Nueva plantilla".',
          'Elegí: "Crear nueva plantilla", "Usar una plantilla anterior" o "Utilizar modelo de HUMA".',
          "Completá nombre, asunto y cuerpo. Sumá variables (como el nombre) y mirá la vista previa.",
          'Tocá "Guardar cambios".',
        ],
      },
      {
        id: "edit",
        title: "Editar o eliminar una plantilla",
        keys: ["editar plantilla", "eliminar plantilla", "borrar plantilla", "duplicar"],
        steps: [
          "En Plantillas buscá la plantilla.",
          '"Editar" para cambiarla y "Guardar cambios"; "Eliminar" para borrarla (pide confirmación).',
        ],
      },
    ],
  },
  {
    id: "admin",
    label: "Administración",
    to: "/dashboard/admin",
    intro: "En Administración manejás quién accede a HUMA, sus permisos y tu plan.",
    keys: ["administracion", "admin", "usuarios", "permisos", "accesos", "plan"],
    tasks: [
      {
        id: "invite",
        title: "Invitar a alguien",
        keys: ["invitar", "agregar administrador", "nuevo usuario", "dar acceso", "sumar usuario"],
        steps: [
          "Entrá a Administración.",
          'Tocá "Agregar administrador" (acceso completo) o "Agregar colaborador con permisos" (acceso a algunos módulos).',
          'Completá nombre y apellido, correo corporativo y puesto, y tocá "Enviar invitación".',
        ],
        tip: "La cantidad de administradores depende de tu plan; los líderes con permisos son ilimitados.",
      },
      {
        id: "permissions",
        title: "Cambiar permisos",
        keys: ["permisos", "editar permisos", "rol", "que puede ver", "modulos"],
        steps: [
          "En Administración, tocá el lápiz en la persona.",
          'En "Permisos por módulo" elegí qué puede ver o editar.',
          'Tocá "Guardar permisos".',
        ],
      },
      {
        id: "remove",
        title: "Quitar un acceso",
        keys: ["quitar acceso", "eliminar usuario", "sacar acceso", "borrar usuario"],
        steps: ["En Administración, tocá el tacho en la persona y confirmá."],
      },
      {
        id: "plan",
        title: "Cambiar de plan",
        keys: [
          "plan",
          "cambiar plan",
          "precio",
          "precios",
          "suscripcion",
          "upgrade",
          "esencial",
          "pro",
          "huma+",
          "empresas",
        ],
        steps: [
          'En Administración bajá a "Planes disponibles" (o tocá "Cambiar plan").',
          "Hay tres: Esencial, Pro y HUMA+. Se paga por colaborador activo, con un mínimo por plan, y cambian las funciones y la cantidad de administradores.",
          'Tocá "Elegir plan" en el que quieras: el cambio es inmediato.',
        ],
      },
    ],
  },
  {
    id: "settings",
    label: "Ajustes",
    to: "/dashboard/settings",
    intro: "En Ajustes personalizás HUMA para tu empresa.",
    keys: ["ajustes", "configuracion", "preferencias", "personalizar"],
    tasks: [
      {
        id: "theme",
        title: "Modo claro u oscuro",
        keys: ["modo oscuro", "modo claro", "tema", "dark", "oscuro"],
        steps: [
          "Entrá a Ajustes → Apariencia.",
          'Elegí "Modo claro" o "Modo oscuro". Se aplica al instante.',
        ],
      },
      {
        id: "language",
        title: "Cambiar el idioma",
        keys: ["idioma", "ingles", "english", "espanol", "lenguaje"],
        steps: ["Entrá a Ajustes → Idioma.", "Elegí Español o English."],
      },
      {
        id: "menu",
        title: "Personalizar el menú",
        keys: ["personalizar menu", "ordenar menu", "ocultar seccion", "reordenar", "menu lateral"],
        steps: [
          "Entrá a Ajustes → Personalizar menú.",
          "Arrastrá los ítems para cambiar el orden y usá el interruptor para mostrar u ocultar cada sección.",
          '"Restaurar orden" vuelve todo como estaba.',
        ],
      },
      {
        id: "brand",
        title: "Nombre y logo de la empresa",
        keys: ["logo", "nombre de la empresa", "marca", "subir logo", "empresa"],
        steps: [
          "Entrá a Ajustes.",
          'En "Nombre de la empresa" escribí el nombre (si no hay logo, se usan sus iniciales).',
          'En "Logos" tocá "Subir logo" (hasta 1 MB).',
        ],
      },
    ],
  },
];

const MENU_CHOICES: HumiChoice[] = [
  ...GUIDE.map((s): HumiChoice => ({ kind: "section", id: s.id, label: s.label })),
  { kind: "other", label: "Otro" },
];
const BACK: HumiChoice = { kind: "menu", label: "Ver secciones" };

export const HUMI_GREETING: HumiReply = {
  text: "¡Hola, soy Humi! Espero que estés teniendo un gran día. ¿En qué puedo ayudarte? Elegí la sección sobre la que querés que te ayude:",
  choices: MENU_CHOICES,
};

export const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9@ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const sectionById = (id: string) => GUIDE.find((s) => s.id === id);
const goTo = (s: GuideSection): HumiLink => ({ label: `Ir a ${s.label}`, to: s.to });

export function menuReply(): HumiReply {
  return { text: "¿Sobre qué sección querés que te ayude?", choices: MENU_CHOICES };
}

export function otherReply(): HumiReply {
  return { text: "¡Ok! Contame con qué puedo ayudarte. Escribilo con tus palabras." };
}

export function sectionReply(id: string): HumiReply {
  const s = sectionById(id);
  if (!s) return menuReply();
  return {
    text: `${s.intro} ¿Con qué te ayudo?`,
    choices: [
      ...s.tasks.map(
        (t): HumiChoice => ({ kind: "task", section: s.id, id: t.id, label: t.title }),
      ),
      BACK,
    ],
    links: [goTo(s)],
  };
}

export function taskReply(sectionId: string, taskId: string): HumiReply {
  const s = sectionById(sectionId);
  const t = s?.tasks.find((x) => x.id === taskId);
  if (!s || !t) return menuReply();
  const others = s.tasks
    .filter((x) => x.id !== t.id)
    .slice(0, 3)
    .map((x): HumiChoice => ({ kind: "task", section: s.id, id: x.id, label: x.title }));
  return {
    text: `${t.title}, paso a paso:`,
    steps: t.tip ? [...t.steps, `💡 ${t.tip}`] : t.steps,
    links: [goTo(s)],
    choices: [...others, BACK],
  };
}

// Charla general (saludos, datos en vivo, soporte) que no es un paso a paso de una sección.
type SmallTalk = { id: string; keys: string[]; reply: (ctx?: HumiContext) => HumiReply };
const SMALL_TALK: SmallTalk[] = [
  {
    id: "greeting",
    keys: ["hola", "buen dia", "buenas", "buenas tardes", "buenas noches", "hey", "que tal"],
    reply: () => ({
      text: "¡Hola! 😊 Contame qué necesitás o elegí una sección.",
      choices: [BACK],
    }),
  },
  {
    id: "thanks",
    keys: ["gracias", "genial", "perfecto", "buenisimo", "joya", "excelente", "listo"],
    reply: () => ({ text: "¡De nada! Si necesitás algo más, acá estoy. 💜", choices: [BACK] }),
  },
  {
    id: "about",
    keys: [
      "quien sos",
      "que sos",
      "humi",
      "que podes hacer",
      "ayuda",
      "como funciona",
      "que es huma",
      "que hace huma",
    ],
    reply: () => ({
      text: "Soy Humi, el asistente de HUMA. Te explico paso a paso cómo hacer cualquier cosa en la plataforma y te llevo a la sección indicada.",
      choices: MENU_CHOICES,
    }),
  },
  {
    id: "headcount",
    keys: [
      "cuantas personas",
      "cuantos empleados",
      "cuantos colaboradores",
      "cuanta gente",
      "headcount",
      "tamano del equipo",
      "cuantos somos",
    ],
    reply: (c) => ({
      text: c
        ? `Hoy hay ${c.active} personas en nómina${c.leaving ? ` (${c.leaving} en proceso de baja)` : ""} y ${c.upcoming} próximos ingresos.`
        : "Podés ver el total de personas en Nómina.",
      links: [
        { label: "Ir a Nómina", to: "/dashboard/payroll" },
        { label: "Ir a Analytics", to: "/dashboard/analytics" },
      ],
    }),
  },
  {
    id: "support",
    keys: [
      "soporte",
      "persona real",
      "humano",
      "hablar con alguien",
      "contacto",
      "no funciona",
      "problema",
      "bug",
      "reclamo",
      "falla",
    ],
    reply: () => ({
      text: `Te paso con el equipo de HUMA: escribinos a ${SUPPORT_EMAIL} contando qué pasó y te respondemos a la brevedad.`,
      support: true,
    }),
  },
];

const FALLBACK: HumiReply = {
  text: `Mmm, esa no la sé todavía 🙈. Escribile al equipo de HUMA a ${SUPPORT_EMAIL} y te ayudan con eso.`,
  support: true,
  choices: [BACK],
};

/** Suma puntos por cada palabra clave presente; las frases largas pesan más. */
function score(q: string, keys: string[]) {
  return keys.reduce(
    (s, k) =>
      q.includes(` ${k} `) || (k.length > 5 && q.includes(k)) ? s + k.split(" ").length : s,
    0,
  );
}

/** Interpreta una pregunta libre: busca el paso a paso que mejor coincide, o charla general. */
export function humiReply(question: string, ctx?: HumiContext): HumiReply & { intent: string } {
  const q = ` ${normalize(question)} `;
  let best: { intent: string; points: number; reply: () => HumiReply } = {
    intent: "fallback",
    points: 0,
    reply: () => FALLBACK,
  };
  const consider = (intent: string, points: number, reply: () => HumiReply) => {
    if (points > best.points) best = { intent, points, reply };
  };
  for (const t of SMALL_TALK) consider(t.id, score(q, t.keys), () => t.reply(ctx));
  for (const s of GUIDE) {
    // El nombre de la sección suma un poco a sus tareas, así "cancelar baja en offboarding" va a Offboarding.
    const sectionPoints = score(q, s.keys) * 0.5;
    for (const t of s.tasks) {
      const own = score(q, [...t.keys, normalize(t.title)]);
      if (own) consider(`${s.id}/${t.id}`, own + sectionPoints, () => taskReply(s.id, t.id));
    }
    // Si solo nombra la sección ("encuestas"), muestra sus opciones.
    consider(`section:${s.id}`, sectionPoints * 2 - 0.25, () => sectionReply(s.id));
  }
  return { ...best.reply(), intent: best.intent };
}
