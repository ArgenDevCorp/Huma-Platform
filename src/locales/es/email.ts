// Mails de sistema que manda el núcleo de B4 (src/server/email/render.ts). Claves solo se
// agregan. Interpolación {variable}; todo valor se escapa antes de entrar al HTML.
export default {
  layout: {
    footer: "Enviado por HUMA en nombre de {company}.",
    automated: "Este es un mensaje automático; si respondés, le llega a RR.HH. de {company}.",
    automatedNoReply: "Este es un mensaje automático; no respondas a esta dirección.",
    linkFallback: "Si el botón no funciona, copiá y pegá este link en tu navegador:",
    greeting: "Hola {name}:",
    greetingNoName: "Hola:",
  },
  recruitingApplyVerification: {
    subject: "Confirmá tu correo para postularte en {company}",
    body: "Recibimos tu postulación a {job} en {company}. Confirmá tu correo para completar el proceso.",
    bodyNoJob:
      "Recibimos una solicitud de postulación. Confirmá tu correo para completar el proceso.",
    cta: "Revisar y confirmar",
    note: "Si no solicitaste la postulación, podés ignorar este correo.",
  },
  recruitingInterview: {
    subject: {
      invited: "Entrevista con {company}",
      rescheduled: "Cambió el horario de tu entrevista con {company}",
      cancelled: "Se canceló tu entrevista con {company}",
    },
    subjectNoCompany: {
      invited: "Invitación a una entrevista",
      rescheduled: "Cambió el horario de tu entrevista",
      cancelled: "Se canceló tu entrevista",
    },
    intro: {
      invited: "{company} te invita a una entrevista por la búsqueda {job}.",
      rescheduled: "{company} cambió el horario de tu entrevista por la búsqueda {job}.",
      cancelled: "{company} canceló tu entrevista por la búsqueda {job}.",
    },
    introNoJob: {
      invited: "Te invitamos a una entrevista.",
      rescheduled: "Cambió el horario de tu entrevista.",
      cancelled: "Se canceló tu entrevista.",
    },
    time: "Fecha y hora",
    previousTime: "Horario que tenía",
    duration: "Duración: {minutes} minutos.",
    location: "Lugar",
    calendarNote: "Adjuntamos la invitación para que la agregues a tu calendario.",
    cancelledNote: "Si tu calendario tenía la entrevista, el adjunto la quita.",
  },
  recruitingApplyPaused: {
    subject: "Pausamos las postulaciones del portal de {company}",
    body: "Las postulaciones desde el portal de empleos quedaron en pausa hasta el {date} porque llegó un volumen inusual de solicitudes de verificación. Las postulaciones ya confirmadas no se ven afectadas.",
    bodyNoDate:
      "Las postulaciones desde el portal de empleos quedaron en pausa porque llegó un volumen inusual de solicitudes de verificación. Las postulaciones ya confirmadas no se ven afectadas.",
    next: "Si el volumen era esperable (por ejemplo, una búsqueda muy difundida), podés reanudarlas desde Ajustes → Selección. Si no, se reanudan solas al terminar la pausa.",
    nextDailyCap:
      "Se alcanzó el máximo diario de solicitudes de verificación: se reanudan solas al terminar la pausa, cuando se renueva el cupo del día.",
    cta: "Revisar Selección",
  },
  recruitingRejection: {
    subject: "Tu postulación en {company}",
    body: "Gracias por postularte a {job} en {company}. Revisamos tu postulación y en esta oportunidad decidimos avanzar con otras personas.",
    bodyNoJob:
      "Gracias por postularte en {company}. Revisamos tu postulación y en esta oportunidad decidimos avanzar con otras personas.",
    closing:
      "Te agradecemos el tiempo y el interés. Este correo es automático: no hace falta responderlo.",
  },
  invitation: {
    subject: "{company} te invita a HUMA",
    body: "{company} te invitó a sumarte a su espacio en HUMA. Para aceptar la invitación y crear tu contraseña, entrá al link de abajo.",
    cta: "Aceptar invitación",
    expires: "El link vence el {date}. Si no esperabas este mail, ignoralo.",
  },
  portalInvitation: {
    subject: "{company} te da acceso a tu portal en HUMA",
    body: "{company} te invitó al portal de colaboradores de HUMA, donde vas a poder ver tus datos y pedir tus vacaciones y licencias. Para activar tu acceso y crear tu contraseña, entrá al link de abajo.",
    cta: "Activar mi acceso",
    expires: "El link vence el {date}. Si no esperabas este mail, ignoralo.",
  },
  absenceRequest: {
    absenceFallback: "una ausencia",
    range: "del {from} al {to}",
    oneDay: "el {from}",
    halfDay: "Incluye medio día.",
    onBehalf: "Te llega porque reemplazás a {name} en las aprobaciones.",
    pendingSubject: "{requester} pidió {type} {range}",
    pendingBody:
      "{requester} pidió {type} {range} en {company}. Revisá su saldo, quién más del equipo falta en esas fechas y decidí.",
    pendingCta: "Revisar y decidir",
    pendingNoLink: "Para decidir, entrá a «Mi equipo» en tu portal de HUMA.",
    portalCta: "Abrir mi portal",
    linkExpires: "El link vence el {date} y sirve una sola vez.",
    reminderSubject: "Recordatorio: {requester} espera tu respuesta",
    reminderBody:
      "{requester} todavía espera tu respuesta por {type} {range}. Si no se decide pronto, la solicitud pasa al siguiente aprobador.",
    approvedSubject: "Aprobaron tu pedido de {type}",
    approvedBody: "{decider} aprobó tu pedido de {type} {range}.",
    rejectedSubject: "Tu pedido de {type} no fue aprobado",
    rejectedBody: "{decider} no aprobó tu pedido de {type} {range}.",
    cancelledByHrSubject: "Se anuló tu pedido de {type}",
    cancelledByHrBody: "RR.HH. de {company} anuló tu pedido de {type} {range}.",
    deciderFallback: "Tu aprobador",
    comment: "Comentario: {comment}",
    noticeSubject: "{requester} avisó una ausencia",
    noticeBody: "{requester} avisó que va a estar ausente {range}. No hace falta que hagas nada.",
    cancelledSubject: "{requester} canceló su ausencia",
    cancelledBody: "{requester} canceló su ausencia aprobada {range}.",
  },
  preboardingLink: {
    subject: "{company}: completá tus datos de ingreso",
    body: "¡Bienvenido/a! {company} te pide que completes tus datos personales y subas la documentación para tu ingreso.",
    cta: "Completar mis datos",
    expires: "El link es personal y vence el {date}. No lo compartas.",
  },
  documentReminder: {
    subject: "{company}: tenés un documento pendiente de firma",
    body: "Te recordamos que tenés un documento pendiente de firma: {document}. Ingresá a HUMA para revisarlo.",
    bodyNoTitle:
      "Te recordamos que tenés un documento pendiente de firma. Ingresá a HUMA para revisarlo.",
    cta: "Ir a HUMA",
  },
  preboardingSubmitted: {
    subject: "{company}: llegó un preboarding",
    body: "{employee} completó su preboarding. Revisá los datos y la documentación en HUMA.",
    bodyNoName:
      "Un ingresante completó su preboarding. Revisá los datos y la documentación en HUMA.",
    cta: "Ver ingresos",
  },
  leadNotification: {
    subject: "Nuevo contacto desde la web de HUMA ({form})",
    body: "Llegó un contacto nuevo desde el formulario de la web:",
    formContact: "contacto",
    formDemo: "demo",
    fields: {
      name: "Nombre",
      email: "Mail",
      company: "Empresa",
      country: "País",
      phone: "Teléfono",
      plan: "Plan",
      employees: "Empleados",
      message: "Mensaje",
      day: "Día",
      slot: "Franja",
    },
  },
  // B5. DRAFT_LEGAL: el aviso de anonimato es un borrador pendiente de revisión legal.
  surveyInvitation: {
    subject: "{company}: tu opinión en «{campaign}»",
    body: "{company} te invita a responder la encuesta «{campaign}». Te lleva pocos minutos.",
    // DRAFT_LEGAL: pendiente de revisión legal (B5).
    anonymity:
      "Tus respuestas son anónimas: no guardamos quién respondió qué. {company} solo ve resultados de grupos de {min} personas o más.",
    // DRAFT_LEGAL: encuestas identificadas (flag de plataforma apagado hasta la revisión legal).
    identified:
      "Esta encuesta no es anónima: cada respuesta se guarda con tu {fields}. La ven las personas de {company} con permiso de edición en Encuestas, cuando la campaña cierra.",
    identifiedFields: { name: "nombre", position: "puesto", team: "equipo" },
    cta: "Responder la encuesta",
    closes: "El link es personal y se puede usar una sola vez, hasta el {date}. No lo compartas.",
    noClose: "El link es personal y se puede usar una sola vez. No lo compartas.",
  },
  surveyReminder: {
    subject: "Recordatorio: «{campaign}» de {company}",
    body: "Todavía no respondiste la encuesta «{campaign}» de {company}. Si ya la respondiste, ignorá este mail.",
    cta: "Responder la encuesta",
  },
  // B6: electronic acknowledgement (docs/B6-DESIGN.md §6). The code goes only in the body.
  signatureRequest: {
    subject: "{company} te envió un documento para tu conformidad",
    body: "{company} te envió «{document}». Abrilo, leelo y, si estás de acuerdo, confirmá tu conformidad. El link es personal: no lo reenvíes.",
    message: "Mensaje de {company}:",
    cta: "Ver documento",
    expires: "El link vence el {date}.",
  },
  signatureReminder: {
    subject: "Recordatorio: «{document}» espera tu conformidad",
    body: "Todavía no diste tu conformidad con «{document}» de {company}. El link es personal: no lo reenvíes.",
    cta: "Ver documento",
  },
  signatureOtp: {
    subject: "Tu código de firma de {company}",
    body: "Tu código es {code}. Vence en 10 minutos.",
    ignore: "Si no lo pediste, ignorá este mail: nadie puede firmar sin el código.",
  },
  signatureReceipt: {
    subject: "Confirmamos tu conformidad con «{document}»",
    body: "Registramos tu conformidad el {date}. Huella del documento (SHA-256): {sha}",
    download: "Podés descargar el documento y la constancia desde el link durante 30 días.",
    cta: "Ver constancia",
  },
  // B15: payslips (params.payslip on signature_request / signature_reminder).
  payslipRequest: {
    subject: "{company} te envió tu recibo de sueldo: «{document}»",
    body: "{company} te envió «{document}». Abrilo, revisalo y confirmá que lo recibiste. Si hay un error (por ejemplo, no es tu recibo), avisá desde el mismo link. El link es personal: no lo reenvíes.",
    cta: "Ver recibo",
  },
  payslipReminder: {
    subject: "Recordatorio: confirmá la recepción de «{document}»",
    body: "Todavía no confirmaste la recepción de «{document}» de {company}. El link es personal: no lo reenvíes.",
    cta: "Ver recibo",
  },
  payslipEscalation: {
    subject: "Recibos de sueldo pendientes en tu equipo: {label}",
    body: "Estas personas de tu equipo todavía no confirmaron la recepción de «{document}»:",
    more: "y {count} más.",
    note: "Si podés, recordales que revisen el mail de {company}.",
  },
  buddy: {
    newHireFallback: "la persona que ingresa",
    due: "para el {date}",
    overdue: "vencida el {date}",
    noTasks: "Por ahora no tenés tareas asignadas en el checklist de onboarding.",
  },
  buddyAssigned: {
    subject: "Sos referente de {newHire} en {company}",
    body: "{company} te eligió como referente de {newHire}: vas a acompañar su ingreso y sus primeras semanas.",
    start: "Ingresa el {date}.",
    position: "Puesto: {position}.",
    area: "Área: {area}.",
    leader: "Su líder es {leader}.",
    tasks: "Tus tareas como referente:",
    kit: "En el kit de referente tenés los recursos que preparó la empresa.",
    cta: "Ver kit de referente",
    expires: "El link es personal y vence el {date}.",
  },
  buddyReminder: {
    subject: "Recordatorio: tareas de referente con {newHire}",
    body: "Tenés tareas pendientes como referente de {newHire} en {company}:",
  },
  // Onboarding task assigned to a person (automation onboarding_task_assigned).
  onboardingTaskAssigned: {
    subject: "Tenés tareas del onboarding de {newHire}",
    body: "En {company} te asignaron tareas del onboarding de {newHire}:",
    portal: "Podés marcarlas como hechas desde «Mis pendientes» en tu portal.",
    cta: "Ver mis pendientes",
  },
  // B20: onboarding check-ins (identified, never "anonymous survey") and HR mails.
  onboardingPulse: {
    subjectNewHire: "¿Cómo va tu incorporación a {company}? Check-in de {stage}",
    subjectAbout: "Check-in sobre la incorporación de {name} en {company}",
    bodyNewHire:
      "{company} te pide unos minutos para un check-in breve sobre tu {stage}. Son pocas preguntas y nos ayudan a acompañarte.",
    bodyAbout:
      "{company} te pide unos minutos para un check-in breve sobre cómo va la incorporación de {name} ({stage}).",
    // DRAFT_LEGAL: texto en revisión legal (decisión 1 de B20, Ley 25.326 art. 6).
    noticeNewHire:
      "Este check-in no es anónimo: tus respuestas las ven las personas de {company} con permiso para gestionar el onboarding (normalmente RR.HH.), para acompañarte. No se le mandan a tu líder ni a tu referente. Responder es voluntario. No escribas datos de salud ni de otras personas.",
    // DRAFT_LEGAL: texto en revisión legal (decisión 1 de B20, Ley 25.326 art. 6).
    noticeAbout:
      "Este check-in no es anónimo: tus respuestas sobre {name} las ven las personas de {company} con permiso para gestionar el onboarding (normalmente RR.HH.). No se le mandan a {name}. Responder es voluntario. No escribas datos de salud.",
    cta: "Responder el check-in",
    expires: "El link es personal y vence el {date}.",
    nameFallback: "la persona que ingresó",
    stages: {
      first_week: "primera semana",
      first_month: "primer mes",
      third_month: "tercer mes",
    },
  },
  onboardingPulseReminder: {
    subjectNewHire: "Recordatorio: check-in de tu {stage} en {company}",
    subjectAbout: "Recordatorio: check-in sobre {name} en {company}",
    body: "Todavía podés responder el check-in. Es voluntario y lleva un par de minutos.",
  },
  onboardingHelp: {
    subject: "{name} pidió que RR.HH. lo/la contacte",
    body: "{name} pidió en su check-in de onboarding que alguien de RR.HH. lo/la contacte. Te sugerimos escribirle hoy.",
    bodyNoName: "Una persona pidió en su check-in de onboarding que alguien de RR.HH. la contacte.",
    note: "Recibís este aviso porque te suscribiste al resumen del onboarding en {company}.",
    cta: "Ver salud del onboarding",
  },
  onboardingDigest: {
    subject: "Resumen diario del onboarding en {company}",
    intro: "Esto pasó en el onboarding de {company} en las últimas 24 horas:",
    countCheckIn: "Check-ins que piden atención: {count}",
    countOverdue: "Personas con tareas vencidas: {count}",
    countNoBuddy: "Personas sin referente: {count}",
    itemsTitle: "Personas:",
    reasons: {
      check_in: "check-in para revisar",
      overdue_tasks: "tareas vencidas",
      no_buddy: "todavía no tiene referente",
    },
    cta: "Ver salud del onboarding",
    note: "Podés darte de baja desde el panel de salud del onboarding.",
  },
  securityPasskeyAdded: {
    subject: "Registraste una passkey nueva en HUMA",
    body: "Se registró una passkey nueva en tu cuenta de HUMA: {name}.",
    bodyNoName: "Se registró una passkey nueva en tu cuenta de HUMA.",
    warning:
      'Si no fuiste vos, entrá a HUMA, borrala desde Mi cuenta y cambiá tu contraseña con "Olvidé mi contraseña", que también borra todas las passkeys.',
    cta: "Ir a Mi cuenta",
  },
};
