export default {
  layout: {
    homeAriaLabel: "huma, inicio",
    navPrivacy: "Privacidad",
    navTerms: "Términos",
    navSecurity: "Seguridad",
    lastUpdated: "Última actualización:",
    questionsPrefix: "¿Dudas sobre este documento? Escribinos a",
  },
  privacy: {
    metaTitle: "Política de privacidad",
    metaDescription: "Cómo HUMA trata los datos personales de las empresas y sus colaboradores.",
    title: "Política de privacidad",
    intro:
      "En HUMA trabajamos con información de personas, y la cuidamos como tal. Acá contamos qué datos tratamos, para qué, cómo los protegemos y qué derechos tenés.",
    whoWeAre: {
      heading: "1. Quiénes somos y qué rol cumplimos",
      p1: "HUMA es una plataforma de Recursos Humanos para pymes y startups. Cada empresa que contrata HUMA es la",
      controller: "responsable",
      p2: "de los datos de sus colaboradores; HUMA actúa como",
      processor: "encargada del tratamiento",
      p3: ": los guarda y procesa solo para prestar el servicio y según las instrucciones de esa empresa.",
    },
    dataWeProcess: {
      heading: "2. Qué datos tratamos",
      usersLabel: "De las personas usuarias de la empresa",
      usersText:
        "(administradores y personas con permisos): nombre, mail corporativo, puesto y registros de uso.",
      employeesLabel: "De los colaboradores",
      employeesText:
        ", según lo que cargue la empresa: datos laborales (puesto, área, fecha de ingreso, modalidad), datos personales (documento, fecha de nacimiento, nacionalidad, contacto), contactos de emergencia y documentación del legajo.",
      surveysLabel: "Respuestas a encuestas",
      // Decisión del dueño (2026-12-11), sin revisión de abogado: anónimas e identificadas, mínimo 3.
      surveysText:
        ", que en las encuestas anónimas se muestran siempre de forma agrupada y nunca de manera individual. Cuando un grupo tiene menos de 3 respuestas, sus resultados no se muestran por separado y se suman al total de la empresa. En las encuestas identificadas, cada respuesta se guarda además con el nombre, el puesto y/o el equipo de la persona, y eso se le avisa con claridad antes de responder (ver sección 4).",
      contactsLabel: "De quienes nos contactan",
      contactsText: "desde la web: nombre, mail, empresa, país y la información del formulario.",
    },
    purposes: {
      heading: "3. Para qué los usamos",
      service:
        "Prestar el servicio: legajos, onboarding, offboarding, documentos, encuestas y reportes.",
      support: "Dar soporte, avisar cambios importantes y facturar el plan contratado.",
      improve: "Mejorar la plataforma con información agregada y anonimizada.",
      noSale: "No vendemos datos personales ni los usamos para publicidad de terceros.",
    },
    // Decisión del dueño (2026-12-11), sin revisión de abogado (docs/plan/PENDIENTES-USUARIO.md).
    surveys: {
      heading: "4. Encuestas anónimas e identificadas",
      types:
        "Cada encuesta es anónima o identificada. La empresa elige el tipo al lanzarla y no puede cambiarlo después. La persona invitada ve de qué tipo es antes de responder, en el mail de invitación y arriba del formulario. Las encuestas automáticas de ingreso y de salida son siempre anónimas.",
      anonymousSees:
        "Encuestas anónimas, qué ve la empresa: solo resultados agrupados, nunca respuestas individuales, un corte por vez (área, sede o antigüedad, sin cruzarlos) y recién cuando la campaña cierra. Cuando un grupo tiene menos de 3 respuestas, sus resultados no se muestran por separado y se suman al total de la empresa. Los comentarios se muestran sin datos de quién los escribió y en orden aleatorio.",
      anonymousDoesNotSee:
        "Encuestas anónimas, qué no ve: quién respondió qué. La respuesta se guarda sin nombre ni mail, solo con el día, el área, la sede y una banda de antigüedad (menos de 1 año, 1 a 3, más de 3). HUMA no guarda el vínculo entre la persona invitada y su respuesta, y nadie de la empresa (ni sus administradores) puede leer respuestas individuales.",
      anonymousLimit:
        "Límite: la empresa sí sabe a quién invitó y a quién le mandamos recordatorios porque todavía no había respondido. La invitación y la respuesta se registran en el mismo momento, por lo que HUMA no garantiza el anonimato frente a un análisis forense de la base de datos.",
      identified:
        "Encuestas identificadas: cada respuesta se guarda con los datos de la persona que la empresa eligió al lanzarla (nombre, puesto y/o equipo). Antes de responder, la persona ve un aviso destacado de que la encuesta no es anónima y de qué datos se comparten. Las respuestas individuales con esos datos solo las ven las personas de la empresa con permiso de edición en Encuestas (por ejemplo, RR.HH.), recién cuando la campaña cierra, y cada consulta queda registrada. Los resultados agrupados siguen la misma regla de 3 respuestas. Responder es voluntario.",
      previous:
        "Las encuestas lanzadas antes del 11/12/2026 conservan las condiciones con las que se lanzaron: son anónimas y sus grupos necesitan 5 respuestas o más.",
      roles:
        "La empresa cliente es la responsable del tratamiento de estas respuestas y HUMA actúa como encargada, según la Ley 25.326.",
      retention:
        "Las respuestas se conservan mientras la empresa sea cliente y se eliminan junto con sus datos al darse de baja. Las invitaciones se conservan para no invitar dos veces a la misma persona.",
    },
    sharing: {
      heading: "5. Con quién los compartimos",
      body: "Solo con proveedores que necesitamos para operar (por ejemplo, alojamiento en la nube y envío de mails), bajo acuerdos de confidencialidad, o cuando lo exija una autoridad competente. Si algún proveedor está fuera de Argentina, exigimos niveles de protección adecuados.",
    },
    retention: {
      heading: "6. Cuánto tiempo los guardamos",
      body: "Mientras la empresa mantenga su cuenta activa. Al finalizar el servicio, la empresa puede exportar su información; después la eliminamos dentro de los 90 días, salvo lo que debamos conservar por obligación legal.",
    },
    rights: {
      heading: "7. Tus derechos",
      body: "Según la Ley 25.326 de Protección de Datos Personales, podés pedir acceso, rectificación, actualización o supresión de tus datos. Si sos colaborador de una empresa cliente, te recomendamos hacerlo primero con tu empresa; también podés escribirnos a",
      authority:
        "La Agencia de Acceso a la Información Pública, como órgano de control de la Ley 25.326, atiende denuncias y reclamos relacionados con el incumplimiento de las normas sobre protección de datos personales.",
    },
    changes: {
      heading: "8. Cambios",
      body: "Si cambiamos esta política, actualizamos la fecha de arriba y avisamos a las empresas clientes con anticipación cuando el cambio sea importante.",
    },
  },
  security: {
    metaTitle: "Seguridad",
    metaDescription: "Cómo protege HUMA la información de las empresas y sus equipos.",
    title: "Seguridad",
    intro:
      "La información de un equipo de trabajo es sensible. Estas son las prácticas con las que la protegemos.",
    access: {
      heading: "Acceso por permisos",
      perModule: "Cada empresa define quién puede ver o editar cada módulo, persona por persona.",
      staff: "El equipo de HUMA accede solo con un usuario identificado y para dar soporte.",
      surveys: "Los resultados de encuestas no se muestran para grupos de menos de 3 respuestas.",
      // DRAFT_LEGAL: pendiente de revisión legal (B5).
      surveysDraft:
        "BORRADOR — pendiente de revisión legal. Las respuestas a encuestas son anónimas: no guardamos quién respondió qué. La empresa solo ve resultados de grupos de 5 personas o más y los comentarios sin datos de quién los escribió.",
    },
    data: {
      heading: "Datos protegidos",
      encryption: "Toda la comunicación con la plataforma viaja cifrada (HTTPS).",
      isolation: "La información de cada empresa está separada de la de las demás.",
      backups:
        "Hacemos copias de seguridad periódicas para poder recuperar la información ante un incidente.",
    },
    practices: {
      heading: "Buenas prácticas para tu equipo",
      passwords: "Usá contraseñas largas y únicas, y no las compartas.",
      reviewAccess:
        "Revisá cada tanto quién tiene acceso en Administración y quitá los accesos que ya no hagan falta.",
      signOut: "Cerrá sesión en computadoras compartidas.",
    },
    report: {
      heading: "Si ves algo raro",
      before: "Si detectás un acceso que no reconocés o una posible vulnerabilidad, escribinos a",
      after: ". Lo revisamos con prioridad y te contamos qué hicimos.",
    },
  },
  terms: {
    metaTitle: "Términos y condiciones",
    metaDescription: "Condiciones de uso de la plataforma HUMA.",
    title: "Términos y condiciones",
    intro:
      "Estas condiciones regulan el uso de HUMA por parte de las empresas que contratan el servicio y de las personas que lo usan en su nombre. Al usar la plataforma, las aceptás.",
    service: {
      heading: "1. El servicio",
      body: "HUMA es una plataforma en la nube para gestionar procesos de Recursos Humanos: nómina, legajos, onboarding, offboarding, documentos, calendarios, encuestas, plantillas y reportes. Podemos sumar, mejorar o cambiar funciones para mejorar el servicio.",
    },
    accounts: {
      heading: "2. Cuentas y accesos",
      access:
        "La empresa define quiénes tienen acceso y con qué permisos, dentro de los límites de su plan.",
      password: "Cada persona es responsable de cuidar su contraseña y de no compartir su acceso.",
      data: "La empresa es responsable de que la información que carga sea correcta y de contar con el consentimiento o la base legal para cargar datos de sus colaboradores.",
    },
    billing: {
      heading: "3. Planes, precios y facturación",
      plans:
        "Los planes (Esencial, Pro y HUMA+) se cobran por colaborador activo, con un mínimo mensual por plan. Se debitan por mes, el mismo día del alta de la empresa, con el medio de pago registrado; también se pueden pagar por año (equivale a 10 meses).",
      setup:
        "Esencial y Pro tienen un setup inicial de USD 250 por única vez, bonificado con pago anual. En HUMA+ está incluido.",
      enterprise: "Para más de 200 colaboradores existe el plan Empresas, con precio por volumen.",
      upgrade:
        "Si se sube de plan, el cambio es inmediato y se cobra la diferencia proporcional a los días que quedan del mes.",
      downgrade:
        "Si se baja de plan, el cambio se aplica en el próximo débito; el mes en curso no se reintegra.",
      currency:
        "Los precios están expresados en dólares estadounidenses; el equivalente en moneda local es aproximado y depende de la cotización del día.",
    },
    acceptableUse: {
      heading: "4. Uso aceptable",
      body: "No está permitido usar HUMA para fines ilegales, cargar información que no corresponda, intentar acceder a datos de otras empresas, ni afectar el funcionamiento de la plataforma.",
      // DRAFT_LEGAL: pendiente de revisión legal (B5).
      noReidentificationDraft:
        "BORRADOR — pendiente de revisión legal. La empresa cliente se compromete a no intentar identificar a quién pertenece una respuesta de encuesta anónima, ni por medios técnicos ni pidiéndoselo a las personas.",
    },
    ownership: {
      heading: "5. Propiedad de la información",
      body: "La información que carga la empresa le pertenece. HUMA solo la usa para prestar el servicio, como se explica en la Política de privacidad. La marca, el software y los contenidos de HUMA son de HUMA.",
    },
    cancellation: {
      heading: "6. Baja del servicio",
      body: "La empresa puede dar de baja el servicio cuando quiera; el acceso se mantiene hasta el final del mes ya pagado. Antes de la baja puede exportar su información.",
    },
    liability: {
      heading: "7. Responsabilidad",
      body: "Trabajamos para que HUMA esté disponible y funcione bien, pero no podemos garantizar que el servicio no tenga interrupciones. HUMA no reemplaza el asesoramiento legal, contable ni laboral de la empresa.",
    },
    contact: {
      heading: "8. Contacto y ley aplicable",
      body: "Estas condiciones se rigen por las leyes de la República Argentina. Para cualquier consulta, escribinos a",
    },
  },
};
