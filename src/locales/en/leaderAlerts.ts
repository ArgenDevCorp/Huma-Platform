export default {
  title: "Leader alerts",
  description:
    "Emails to each person's leader on team milestones, with a suggested feedback message. The leader does not need to be a user: the email goes to their work address.",
  loading: "Loading alerts…",
  error: "We couldn't load the leader alerts.",
  saved: "Alert saved",
  invalidLeadDays: "Days in advance must be between 0 and {max}.",
  timezoneNote: "Sent at the chosen hour in the company timezone ({timezone}).",
  withoutLeader_one: "{count} active person has no leader with a work email: no alerts for them.",
  withoutLeader_other:
    "{count} active people have no leader with a work email: no alerts for them.",
  allWithLeader: "Every active person has a leader with a work email.",
  milestones: {
    first_month: "First month",
    three_months: "Three months",
    work_anniversary: "Work anniversary",
    birthday: "Birthday",
    probation_end: "End of probation period",
    onboarding_check_in: "Onboarding check-in worth a conversation",
  },
  milestoneHints: {
    first_month: "One month after the hire date.",
    three_months: "Three months after the hire date.",
    work_anniversary: "Every year on the hire date.",
    birthday: "On the birthday (age is never shown).",
    probation_end:
      "Employees only. Uses the probation end date of the record or, when missing, the hire date plus the company probation months.",
    onboarding_check_in:
      "When the onboarding check-in of someone on their team shows topics worth talking about. Note: each notice goes out because someone answered something worth talking about. The mail has no answers or reasons, and it is not sent when the topic may be the leader. At most one every 30 days per person.",
  },
  fields: {
    enabled: "Active",
    leadDays: "Days in advance",
    sendHour: "Send hour",
    template: "Message",
  },
  suggestedTemplate: "HUMA suggested message",
  probation: {
    title: "Probation period",
    months: "Default probation months",
    hint: "Argentine LCT art. 92 bis: 6 months for permanent contracts. A reminder aid, not a legal computation.",
    save: "Save",
    saved: "Probation period saved",
  },
  recent: {
    title: "Recent sends",
    empty: "No alert has been sent yet.",
    milestone: "Milestone",
    employee: "Person",
    leader: "Leader",
    date: "Milestone date",
    sentAt: "Sent",
  },
  record: {
    title: "End of probation period",
    hint: "Optional: overrides the computation with the company probation months.",
    none: "No own date",
    save: "Save",
    clear: "Clear",
    saved: "Probation end date saved",
  },
  mail: {
    first_month: {
      subject: "{{colaborador}} completes their first month at {{empresa}}",
      body: 'Hi {{nombre}},\n\nOn {{fecha_hito}} {{colaborador}} {{apellido_colaborador}} completes their first month on the team. It is a good moment for a short feedback chat.\n\nSuggested message:\n"{{colaborador}}, your first month with us is done. Thanks for everything you brought. How did it feel? Is there anything we could do differently to support you better?"',
    },
    three_months: {
      subject: "{{colaborador}} completes three months at {{empresa}}",
      body: 'Hi {{nombre}},\n\nOn {{fecha_hito}} {{colaborador}} {{apellido_colaborador}} completes three months on the team. We suggest reviewing together how it is going and the goals ahead.\n\nSuggested message:\n"{{colaborador}}, it has been three months together. I would like to talk about what is going well, what we can improve and your next goals."',
    },
    work_anniversary: {
      subject: "{{colaborador}}'s anniversary at {{empresa}}",
      body: 'Hi {{nombre}},\n\nOn {{fecha_hito}} {{colaborador}} {{apellido_colaborador}} completes {{anios}} year(s) at {{empresa}}.\n\nSuggested message:\n"Happy anniversary, {{colaborador}}! Thanks for your commitment all this time. It is a pleasure to work with you."',
    },
    birthday: {
      subject: "{{colaborador}}'s birthday",
      body: 'Hi {{nombre}},\n\n{{fecha_hito}} is {{colaborador}} {{apellido_colaborador}}\'s birthday.\n\nSuggested message:\n"Happy birthday, {{colaborador}}! Have a great day."',
    },
    probation_end: {
      subject: "{{colaborador}}'s probation period ends",
      body: 'Hi {{nombre}},\n\nOn {{fecha_hito}} the probation period of {{colaborador}} {{apellido_colaborador}} ends. If you have not done it yet, it is a good moment to give feedback and confirm the next steps with HR.\n\nSuggested message:\n"{{colaborador}}, your probation period is ending. I want to share how we see your work and hear how these months felt for you."',
    },
    onboarding_check_in: {
      subject: "A conversation with {{colaborador}} this week",
      body: 'Hi {{nombre}},\n\nWe suggest a 1:1 conversation this week with {{colaborador}} {{apellido_colaborador}} to see how their onboarding is going. HR has the details if you need more context.\n\nSuggested message:\n"{{colaborador}}, do you have some time this week to talk about how you’re feeling on the team?"',
    },
  },
};
