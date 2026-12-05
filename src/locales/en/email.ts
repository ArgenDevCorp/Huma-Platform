// System mails sent by the B4 core (src/server/email/render.ts). Append-only keys.
// Interpolation {variable}; every value is escaped before it enters the HTML.
export default {
  layout: {
    footer: "Sent by HUMA on behalf of {company}.",
    automated: "This is an automated message; replies go to {company}'s HR team.",
    automatedNoReply: "This is an automated message; please do not reply to this address.",
    linkFallback: "If the button does not work, copy and paste this link into your browser:",
    greeting: "Hi {name},",
    greetingNoName: "Hi,",
  },
  invitation: {
    subject: "{company} invited you to HUMA",
    body: "{company} invited you to join their HUMA workspace. To accept the invitation and create your password, open the link below.",
    cta: "Accept invitation",
    expires: "The link expires on {date}. If you were not expecting this email, ignore it.",
  },
  preboardingLink: {
    subject: "{company}: complete your onboarding details",
    body: "Welcome! {company} asks you to fill in your personal details and upload your onboarding documents.",
    cta: "Complete my details",
    expires: "This link is personal and expires on {date}. Do not share it.",
  },
  documentReminder: {
    subject: "{company}: you have a document waiting for your signature",
    body: "This is a reminder that a document is waiting for your signature: {document}. Open HUMA to review it.",
    bodyNoTitle:
      "This is a reminder that a document is waiting for your signature. Open HUMA to review it.",
    cta: "Go to HUMA",
  },
  preboardingSubmitted: {
    subject: "{company}: a preboarding was submitted",
    body: "{employee} completed their preboarding. Review the details and documents in HUMA.",
    bodyNoName: "A new hire completed their preboarding. Review the details and documents in HUMA.",
    cta: "See new hires",
  },
  leadNotification: {
    subject: "New contact from the HUMA website ({form})",
    body: "A new contact arrived from the website form:",
    formContact: "contact",
    formDemo: "demo",
    fields: {
      name: "Name",
      email: "Email",
      company: "Company",
      country: "Country",
      phone: "Phone",
      plan: "Plan",
      employees: "Employees",
      message: "Message",
      day: "Day",
      slot: "Time slot",
    },
  },
};
