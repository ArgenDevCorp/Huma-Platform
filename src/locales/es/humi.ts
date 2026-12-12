export default {
  menu: {
    other: "Otro",
    back: "Ver secciones",
    prompt: "¿Sobre qué sección querés que te ayude?",
  },
  greeting:
    "¡Hola, soy Humi! Espero que estés teniendo un gran día. ¿En qué puedo ayudarte? Elegí la sección sobre la que querés que te ayude:",
  otherPrompt: "¡Ok! Contame con qué puedo ayudarte. Escribilo con tus palabras.",
  goTo: "Ir a {section}",
  goToAccount: "Ir a Mi cuenta",
  sectionPrompt: "{intro} ¿Con qué te ayudo?",
  taskHeading: "{title}, paso a paso:",
  smallTalk: {
    greeting: "¡Hola! 😊 Contame qué necesitás o elegí una sección.",
    thanks: "¡De nada! Si necesitás algo más, acá estoy. 💜",
    about:
      "Soy Humi, el asistente de HUMA. Te explico paso a paso cómo hacer cualquier cosa en la plataforma y te llevo a la sección indicada.",
    headcount: "Hoy hay {active} personas en nómina{leavingNote} y {upcoming} próximos ingresos.",
    headcountLeaving: " ({leaving} en proceso de baja)",
    headcountNoData: "Podés ver el total de personas en Nómina.",
    goToPayroll: "Ir a Nómina",
    goToPeople: "Ir a Personas",
    goToAnalytics: "Ir a Analytics",
    support:
      "Te paso con el equipo de HUMA: escribinos a {email} contando qué pasó y te respondemos a la brevedad.",
  },
  fallback:
    "Mmm, esa no la sé todavía 🙈. Escribile al equipo de HUMA a {email} y te ayudan con eso.",
  chat: {
    dialogLabel: "Chat con Humi",
    subtitle: "Asistente de HUMA · responde al instante",
    close: "Cerrar chat",
    typing: "Humi está escribiendo",
    placeholder: "Escribí tu pregunta…",
    inputLabel: "Tu pregunta para Humi",
    send: "Enviar",
    openBubble: "Abrir chat con Humi",
    closeBubble: "Cerrar chat con Humi",
    mailSubject: "Consulta desde HUMA",
  },
  hireSteps: {
    s1: 'Entrá a Nómina y tocá "Agregar nuevo colaborador" (o, en Legajos, "Crear nuevo legajo").',
    s2: 'Completá los 5 pasos: Datos laborales, Datos personales, Contacto de emergencia, Documentación y Revisión. Avanzás con "Siguiente".',
    s3: 'Si querés que la persona cargue sus propios datos, marcá "Que el colaborador complete sus datos personales" y le mandás el link de pre-boarding.',
    s4: 'En Revisión dejá tildado "Iniciar onboarding al guardar" si ya querés arrancar su checklist.',
    s5: 'Tocá "Dar de alta colaborador". Si te falta información, usá "Guardar borrador": queda en "Altas en borrador" en Nómina y Legajos para retomarla.',
  },
  guide: {
    start: {
      label: "Primeros pasos",
      intro: "Te cuento cómo moverte por HUMA.",
      tasks: {
        navigate: {
          title: "Moverme por HUMA",
          steps: {
            s1: "Usá el menú de la izquierda: cada ítem es una sección (Resumen, Onboarding, Nómina, Legajos, etc.). La que estás viendo queda resaltada en lima.",
            s2: "Resumen es tu página de inicio: ahí ves los números clave y accesos rápidos a todos los módulos.",
            s3: "Desde casi cualquier tabla podés tocar el nombre de una persona para ir directo a su legajo.",
            s4: "Y si no sabés dónde está algo, preguntame: te llevo con un botón. 😉",
          },
          tip: "Podés reordenar u ocultar secciones del menú desde Mi cuenta → Personalizar menú.",
        },
        notifications: {
          title: "Ver mis avisos",
          steps: {
            s1: "Tocá la campana arriba a la derecha.",
            s2: "Ahí aparecen tareas de onboarding pendientes, documentos firmados, ingresos y bajas.",
            s3: "Tocá un aviso para ir directo a donde tenés que actuar.",
          },
        },
        logout: {
          title: "Cerrar sesión",
          steps: {
            s1: 'Tocá "Salir" arriba a la derecha, al lado de la campana.',
          },
        },
      },
    },
    overview: {
      label: "Inicio",
      intro: "Inicio te cuenta las novedades de la semana de tu equipo.",
      tasks: {
        read: {
          title: "Entender el Inicio",
          steps: {
            s1: "Arriba te saluda por tu nombre y te cuenta cuántas novedades hay esta semana.",
            s2: "A la izquierda, lo que hay que gestionar: próximos ingresos (quienes están por arrancar su onboarding) y las bajas planificadas para la semana.",
            s3: "A la derecha, los cumpleaños, los aniversarios en la empresa y los eventos de la semana.",
            s4: "Tocá cualquier novedad para ir directo: al calendario, al legajo de la persona, a su onboarding o a su baja.",
          },
        },
      },
    },
    onboarding: {
      label: "Onboarding",
      intro: "En Onboarding acompañás cada incorporación con un checklist por fases.",
      tasks: {
        hire: {
          title: "Dar de alta a una persona",
        },
        follow: {
          title: "Seguir el onboarding de alguien",
          steps: {
            s1: "Entrá a Onboarding.",
            s2: 'En "Colaboradores en proceso de onboarding" elegí a la persona: ves su "Próxima acción".',
            s3: 'Abajo está su "Checklist de incorporación" por fases. Tildá cada tarea cuando esté hecha.',
            s4: "Las tareas que quedan pendientes también te aparecen en la campana de avisos.",
          },
        },
        editChecklist: {
          title: "Agregar o editar tareas y fases",
          steps: {
            s1: 'En Onboarding, bajá hasta "Checklist de incorporación".',
            s2: 'Tocá "Nueva tarea" y completá nombre, área responsable, persona responsable (opcional) y fecha límite.',
            s3: 'Con "Nueva fase" creás una etapa nueva; ponele nombre y tocá "Crear".',
            s4: 'En cada tarea o fase tenés "Editar", las flechas para subirla o bajarla, "Ocultar" y el tacho para eliminarla.',
          },
        },
        preboarding: {
          title: "Mandar el link de pre-boarding",
          steps: {
            s1: 'Entrá a Onboarding y elegí a la persona en "Colaboradores en proceso de onboarding".',
            s2: 'Tocá "Link de pre-boarding": el link se genera y se copia solo.',
            s3: "Pegáselo por mail o WhatsApp.",
            s4: "La persona completa sus datos y sube su documentación antes del primer día; todo queda guardado en su legajo.",
          },
        },
        startUpcoming: {
          title: "Iniciar el onboarding de un próximo ingreso",
          steps: {
            s1: 'Entrá a Nómina y abrí la pestaña "Próximos ingresos".',
            s2: 'En la fila de la persona tocá "Iniciar onboarding" y confirmá.',
            s3: "Desde ese momento aparece en Onboarding con su checklist.",
          },
        },
      },
    },
    payroll: {
      peopleLabel: "Personas: lista",
      peopleIntro:
        "En Personas está la lista de todas las personas: actuales, próximos ingresos, bajas, historial y todos.",
      label: "Nómina",
      intro:
        "En Nómina está la lista de todas las personas: actuales, próximos ingresos, bajas e historial.",
      tasks: {
        search: {
          title: "Buscar y filtrar colaboradores",
          steps: {
            s1: 'Entrá a Nómina y elegí la pestaña: "Colaboradores actuales", "Próximos ingresos", "Bajas" o "Historial de empleados".',
            s2: 'Escribí en "Buscar colaboradores…" (busca en todos los campos).',
            s3: 'Usá los filtros de Área, Puesto, País y Modalidad. "Limpiar filtros" los borra.',
            s4: "Tocá el título de una columna para ordenar, y el nombre de una persona para abrir su legajo.",
          },
        },
        hire: {
          title: "Agregar un colaborador",
        },
        offboard: {
          title: "Dar de baja a alguien",
          steps: {
            s1: 'Entrá a Nómina, pestaña "Colaboradores actuales", y buscá a la persona.',
            s2: 'En su fila tocá "Dar de baja".',
            s3: "Completá fecha de egreso, tipo de baja, motivo, mail personal y si es recontratable.",
            s4: 'Confirmá: queda "En proceso de baja" y su checklist de salida aparece en Offboarding.',
          },
        },
        cancelExit: {
          title: "Cancelar una baja",
          steps: {
            s1: 'Entrá a Nómina y buscá a la persona (figura "En proceso de baja").',
            s2: 'Tocá "Cancelar baja" y confirmá.',
            s3: "Vuelve a estar activa. También podés hacerlo desde Offboarding.",
          },
        },
        reactivate: {
          title: "Reactivar a alguien que se fue",
          steps: {
            s1: 'Entrá a Nómina y abrí la pestaña "Bajas".',
            s2: 'En la fila de la persona tocá "Reactivar" y confirmá.',
            s3: 'Vuelve a "Colaboradores actuales".',
          },
        },
        csv: {
          title: "Descargar la nómina en CSV",
          steps: {
            s1: "Entrá a Nómina y aplicá los filtros que quieras (la descarga los respeta).",
            s2: 'Tocá "Descargar CSV". Se abre bien en Excel o Google Sheets.',
          },
        },
      },
    },
    records: {
      peopleLabel: "Personas: legajo",
      peopleIntro: "En Personas abrís la ficha de cada persona, con su legajo y documentación.",
      label: "Legajos",
      intro: "En Legajos está la ficha y la documentación de cada persona.",
      tasks: {
        view: {
          title: "Ver el legajo de una persona",
          steps: {
            s1: "Entrá a Legajos y buscá por nombre, número de legajo o área (o filtrá por Área, Año de ingreso y País).",
            s2: 'En la fila tocá "Ver".',
            s3: 'Se despliegan sus datos personales, el contacto de emergencia y el "Gestor documental" con sus carpetas.',
          },
        },
        upload: {
          title: "Cargar un documento",
          steps: {
            s1: 'Entrá a Legajos y, en la fila de la persona, tocá "Cargar archivo".',
            s2: "Elegí el archivo (PDF, imagen o documento) y ponele un nombre.",
            s3: 'Elegí la carpeta del legajo y tocá "Continuar" / "Cargar en el legajo".',
          },
          tip: "Los archivos quedan guardados en este navegador.",
        },
        folder: {
          title: "Crear una carpeta",
          steps: {
            s1: 'En Legajos tocá "Ver" en la persona.',
            s2: 'En "Gestor documental" tocá "Crear carpeta".',
            s3: 'Escribí el nombre (por ejemplo "Certificaciones") y confirmá.',
          },
        },
        files: {
          title: "Ver o descargar documentos",
          steps: {
            s1: 'En Legajos tocá "Ver" en la persona y abrí el "Gestor documental".',
            s2: 'En cada documento usá "Ver" para abrirlo o "Descargar" para bajarlo.',
          },
        },
        sheet: {
          title: "Descargar la ficha completa",
          steps: {
            s1: 'En Legajos, en la fila de la persona, tocá "Descargar".',
            s2: "Se baja una ficha con sus datos y la lista de documentos. Para pasarla a PDF, abrila y usá Imprimir → Guardar como PDF.",
          },
        },
      },
    },
    documents: {
      label: "Documentos",
      intro: "En Documentos mandás documentos a firmar y seguís su estado.",
      tasks: {
        send: {
          title: "Enviar un documento a firmar",
          steps: {
            s1: 'Entrá a Documentos y tocá "Nuevo documento".',
            s2: 'Tocá "Subir PDF" y revisá el nombre del documento.',
            s3: 'Elegí la "Categoría del Legajo": cuando se firme se archiva en esa carpeta.',
            s4: "Buscá y elegí los destinatarios (pueden ser varios).",
            s5: 'Si querés, poné fecha de vencimiento y un mensaje, y tocá "Enviar a firmar".',
          },
        },
        track: {
          title: "Seguir las firmas pendientes",
          steps: {
            s1: "Entrá a Documentos: arriba ves el total, pendientes, firmados y vencidos.",
            s2: 'Usá las pestañas "Pendientes" y "Firmados", el buscador y el filtro por tipo.',
          },
        },
        remind: {
          title: "Mandar un recordatorio",
          steps: {
            s1: 'En Documentos, pestaña "Pendientes", buscá el documento.',
            s2: 'Tocá "Reenviar": queda registrado el día del recordatorio.',
          },
        },
        signed: {
          title: "Marcar como firmado o cancelar",
          steps: {
            s1: "En Documentos, buscá el documento pendiente.",
            s2: '"Marcar firmado" lo pasa a Firmados y lo archiva solo en el legajo de la persona.',
            s3: '"Cancelar" anula el envío.',
          },
        },
      },
    },
    offboarding: {
      label: "Offboarding",
      intro: "En Offboarding acompañás las salidas con un checklist por fases.",
      tasks: {
        start: {
          title: "Iniciar una baja",
          steps: {
            s1: 'Las bajas se inician desde Nómina: en la fila de la persona tocá "Dar de baja".',
            s2: "Completá fecha, tipo, motivo y si es recontratable, y confirmá.",
            s3: "La persona aparece en Offboarding con su checklist de salida.",
          },
        },
        follow: {
          title: "Seguir una baja",
          steps: {
            s1: "Entrá a Offboarding.",
            s2: 'En "Colaboradores en proceso de offboarding" elegí a la persona y mirá su "Próxima acción".',
            s3: 'En el "Checklist de offboarding" tildá cada tarea cuando esté hecha.',
          },
        },
        editChecklist: {
          title: "Editar tareas y fases",
          steps: {
            s1: 'En Offboarding, bajá hasta "Checklist de offboarding".',
            s2: '"Nueva tarea": elegí la fase, nombre, área responsable y fecha límite.',
            s3: '"Nueva fase": nombre y descripción opcional, y "Crear fase".',
            s4: 'En cada tarea tenés "Asignar", "Editar", ocultar, flechas para reordenar y eliminar.',
          },
        },
        cancel: {
          title: "Cancelar una baja",
          steps: {
            s1: "En Offboarding elegí a la persona.",
            s2: 'Tocá "Cancelar baja" y confirmá con "Sí, cancelar baja". Vuelve a estar activa.',
          },
        },
      },
    },
    calendar: {
      label: "Calendarios",
      intro:
        "En Calendarios ves cumpleaños, aniversarios, ingresos, egresos y eventos de la empresa.",
      tasks: {
        browse: {
          title: "Ver los eventos del mes",
          steps: {
            s1: 'Entrá a Calendarios. Cambiá de mes con las flechas o el selector; "Hoy" te vuelve al día actual.',
            s2: "Usá las categorías (Cumpleaños, Aniversario, Ingresos, Egreso, Evento de la empresa…) para mostrar u ocultar tipos de evento.",
            s3: 'A la derecha tenés "Próximos eventos" y "Eventos del mes".',
          },
        },
        add: {
          title: "Agregar un evento",
          steps: {
            s1: 'Tocá "Agregar evento" (o directamente un día del calendario).',
            s2: "Completá título, duración, tipo y, si querés, el equipo.",
            s3: 'Tocá "Guardar".',
          },
        },
        edit: {
          title: "Editar o borrar un evento",
          steps: {
            s1: "Tocá el evento en el calendario.",
            s2: 'Cambiá lo que necesites y tocá "Guardar", o "Eliminar" para borrarlo.',
          },
        },
        greet: {
          title: "Mandar un saludo",
          steps: {
            s1: "Tocá un cumpleaños, aniversario, ingreso o egreso en el calendario.",
            s1List:
              'Buscá el cumpleaños, aniversario, ingreso o egreso en "Próximos eventos" o "Eventos del mes", a la derecha del calendario.',
            s2: 'Usá "Enviar saludo", "Enviar bienvenida" o "Enviar despedida": se abre Gmail con el mail escrito.',
          },
        },
      },
    },
    analytics: {
      label: "Analytics",
      intro: "En Analytics tenés los indicadores de tu equipo, calculados con los datos de Nómina.",
      tasks: {
        read: {
          title: "Leer los indicadores",
          steps: {
            s1: "Arriba hay 8 indicadores: nómina, ingresos, bajas, rotación, variación neta, antigüedad, tiempo hasta la baja y finalización de onboarding.",
            s2: "Cada uno muestra la variación contra el período o mes anterior y contra el año anterior.",
            s3: "Más abajo, gráficos de rotación, salidas, ingresos y composición del equipo (área, país, edad, género, modalidad).",
          },
        },
        filter: {
          title: "Filtrar por período o área",
          steps: {
            s1: "Elegí Mes y Año arriba para fijar el período.",
            s2: 'Si querés afinarlo, usá "Desde" y "Hasta".',
            s3: "Con Área ves todo solo para ese equipo.",
          },
        },
        download: {
          title: "Descargar el resumen",
          steps: {
            s1: "Aplicá los filtros que quieras.",
            s2: 'Tocá "Descargar resumen completo".',
            s3: 'Elegí PDF (la página con todos los gráficos) o CSV (indicadores y tablas) y tocá "Descargar".',
          },
        },
      },
    },
    surveys: {
      label: "Encuestas",
      intro: "En Encuestas lanzás encuestas a tu equipo y seguís sus resultados.",
      tasks: {
        launch: {
          title: "Lanzar una encuesta",
          steps: {
            s1: "Entrá a Encuestas y buscá la plantilla que quieras usar.",
            s2: 'Tocá "Utilizar".',
            s3: "Poné el nombre de esta edición, elegí destinatarios (toda la empresa o un área) y la fecha de cierre.",
            s4: 'Tocá "Lanzar encuesta". Queda en "En curso".',
            s3Real:
              "Poné el nombre de esta edición, elegí destinatarios (toda la empresa, áreas, sedes o ingresos recientes), la fecha de cierre y los recordatorios. Vas a ver cuántas personas quedan afuera por no tener mail laboral.",
            s4Real:
              'Tocá "Lanzar campaña". Cada persona recibe por mail su link personal para responder sin iniciar sesión.',
          },
        },
        create: {
          title: "Crear una encuesta propia",
          steps: {
            s1: 'En Encuestas tocá "Crear nueva encuesta" (o "Editar" en una existente).',
            s2: "Completá nombre, categoría y descripción.",
            s3: 'Agregá las preguntas y tocá "Guardar cambios".',
          },
        },
        close: {
          title: "Seguir o cerrar una encuesta",
          steps: {
            s1: 'En Encuestas mirá la lista "En curso".',
            s2: 'Tocá "Cerrar encuesta" para terminarla antes de la fecha. Pasa a "Finalizadas".',
            s2Real:
              'En "Campañas" ves cuántas personas respondieron. Tocá "Cerrar ahora" para terminarla antes de la fecha (también cierra sola al vencer).',
          },
        },
        results: {
          title: "Ver resultados",
          steps: {
            s1: 'En Encuestas tocá "Ver" en una encuesta, o mirá la sección de resultados.',
            s2: "Ves participación por área, indicadores, evolución y un plan de acción sugerido.",
            s2Real:
              "Los resultados aparecen cuando la campaña cierra: indicadores, cortes por área, sede o antigüedad, comentarios y un plan de acción sugerido. Grupos de menos de 3 respuestas no se muestran.",
          },
          tip: "Por ahora los resultados de clima son datos de ejemplo.",
          tipReal:
            "En las encuestas anónimas nadie de la empresa puede ver quién respondió qué. En las identificadas, quien tiene permiso de edición en Encuestas ve el nombre, puesto o equipo elegidos al lanzarla, y se avisa antes de responder.",
        },
      },
    },
    templates: {
      label: "Plantillas",
      intro: "En Plantillas tenés mails listos para usar con datos que se completan solos.",
      tasks: {
        use: {
          title: "Mandar un mail con una plantilla",
          steps: {
            s1: 'Entrá a Plantillas y tocá "Utilizar" en la que quieras.',
            s2: "Elegí el colaborador (y la fecha, si la plantilla la pide). Las variables se completan con sus datos.",
            s3: 'Tocá "Abrir en Gmail" para mandarlo, o "Copiar texto" para pegarlo donde quieras.',
          },
        },
        create: {
          title: "Crear una plantilla",
          steps: {
            s1: 'En Plantillas tocá "+ Nueva plantilla".',
            s2: 'Elegí: "Crear nueva plantilla", "Usar una plantilla anterior" o "Utilizar modelo de HUMA".',
            s3: "Completá nombre, asunto y cuerpo. Sumá variables (como el nombre) y mirá la vista previa.",
            s4: 'Tocá "Guardar cambios".',
          },
        },
        edit: {
          title: "Editar o eliminar una plantilla",
          steps: {
            s1: "En Plantillas buscá la plantilla.",
            s2: '"Editar" para cambiarla y "Guardar cambios"; "Eliminar" para borrarla (pide confirmación).',
          },
        },
      },
    },
    admin: {
      label: "Administración",
      intro: "En Administración manejás quién accede a HUMA, sus permisos y tu plan.",
      tasks: {
        invite: {
          title: "Invitar a alguien",
          steps: {
            s1: "Entrá a Administración.",
            s2: 'Tocá "Agregar administrador" (acceso completo) o "Agregar colaborador con permisos" (acceso a algunos módulos).',
            s3: 'Completá nombre y apellido, correo corporativo y puesto, y tocá "Enviar invitación".',
          },
          tip: "La cantidad de administradores depende de tu plan; los líderes con permisos son ilimitados.",
        },
        permissions: {
          title: "Cambiar permisos",
          steps: {
            s1: "En Administración, tocá el lápiz en la persona.",
            s2: 'En "Permisos por módulo" elegí qué puede ver o editar.',
            s3: 'Tocá "Guardar permisos".',
          },
        },
        remove: {
          title: "Quitar un acceso",
          steps: {
            s1: "En Administración, tocá el tacho en la persona y confirmá.",
          },
        },
        plan: {
          title: "Cambiar de plan",
          steps: {
            s1: 'En Administración bajá a "Planes disponibles" (o tocá "Cambiar plan").',
            s2: "Hay tres: Esencial, Pro y HUMA+. Se paga por colaborador activo, con un mínimo por plan, y cambian las funciones y la cantidad de administradores.",
            s3: 'Tocá "Elegir plan" en el que quieras: el cambio es inmediato.',
          },
        },
      },
    },
    settings: {
      label: "Ajustes",
      intro:
        "En Mi cuenta elegís tu tema, idioma y menú; en Ajustes, la configuración de la empresa y de cada módulo.",
      tasks: {
        theme: {
          title: "Modo claro u oscuro",
          steps: {
            s1: "Entrá a Mi cuenta (arriba a la derecha) → Apariencia.",
            s2: 'Elegí "Modo claro" o "Modo oscuro". Se aplica al instante.',
          },
        },
        language: {
          title: "Cambiar el idioma",
          steps: {
            s1: "Entrá a Mi cuenta (arriba a la derecha) → Idioma.",
            s2: "Elegí Español o English.",
          },
        },
        menu: {
          title: "Personalizar el menú",
          steps: {
            s1: "Entrá a Mi cuenta → Personalizar menú.",
            s2: "Arrastrá los ítems para cambiar el orden y usá el interruptor para mostrar u ocultar cada sección.",
            s3: '"Restaurar orden" vuelve todo como estaba.',
          },
        },
        brand: {
          title: "Nombre y logo de la empresa",
          steps: {
            s1: "Entrá a Ajustes → Empresa (solo propietarios y administradores).",
            s2: 'En "Nombre visible" escribí el nombre que se muestra en el menú y en los mails.',
            s3: 'En "Logo" tocá "Subir logo" (PNG, JPG o WEBP de hasta 512 KB).',
          },
        },
      },
    },
  },
};
