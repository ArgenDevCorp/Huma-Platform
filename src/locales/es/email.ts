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
  invitation: {
    subject: "{company} te invita a HUMA",
    body: "{company} te invitó a sumarte a su espacio en HUMA. Para aceptar la invitación y crear tu contraseña, entrá al link de abajo.",
    cta: "Aceptar invitación",
    expires: "El link vence el {date}. Si no esperabas este mail, ignoralo.",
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
};
