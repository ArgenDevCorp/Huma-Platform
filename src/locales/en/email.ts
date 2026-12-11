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
  recruitingApplyVerification: {
    subject: "Confirm your email to apply at {company}",
    body: "We received your application to {job} at {company}. Confirm your email to complete the process.",
    bodyNoJob: "We received an application request. Confirm your email to complete the process.",
    cta: "Review and confirm",
    note: "If you did not request an application, you can ignore this email.",
  },
  recruitingInterview: {
    subject: {
      invited: "Interview with {company}",
      rescheduled: "Your interview with {company} was rescheduled",
      cancelled: "Your interview with {company} was cancelled",
    },
    subjectNoCompany: {
      invited: "Interview invitation",
      rescheduled: "Your interview was rescheduled",
      cancelled: "Your interview was cancelled",
    },
    intro: {
      invited: "{company} invites you to an interview for the {job} position.",
      rescheduled: "{company} changed the time of your interview for the {job} position.",
      cancelled: "{company} cancelled your interview for the {job} position.",
    },
    introNoJob: {
      invited: "You are invited to an interview.",
      rescheduled: "The time of your interview changed.",
      cancelled: "Your interview was cancelled.",
    },
    time: "Date and time",
    previousTime: "Previous time",
    duration: "Duration: {minutes} minutes.",
    location: "Location",
    calendarNote: "The attached invitation adds it to your calendar.",
    cancelledNote: "If the interview was in your calendar, the attachment removes it.",
  },
  recruitingApplyPaused: {
    subject: "Careers portal applications paused for {company}",
    body: "Applications from the careers portal are paused until {date} after an unusual volume of verification requests. Applications already confirmed are not affected.",
    bodyNoDate:
      "Applications from the careers portal are paused after an unusual volume of verification requests. Applications already confirmed are not affected.",
    next: "If the volume was expected (for example, a widely shared posting), you can resume them from Settings → Recruiting. Otherwise they resume on their own when the pause ends.",
    nextDailyCap:
      "The daily limit of verification requests was reached: they resume on their own when the pause ends, as the daily allowance renews.",
    cta: "Review Recruiting",
  },
  recruitingRejection: {
    subject: "Your application at {company}",
    body: "Thank you for applying to {job} at {company}. We reviewed your application and decided to move forward with other people this time.",
    bodyNoJob:
      "Thank you for applying at {company}. We reviewed your application and decided to move forward with other people this time.",
    closing: "Thank you for your time and interest. This is an automatic email: no need to reply.",
  },
  invitation: {
    subject: "{company} invited you to HUMA",
    body: "{company} invited you to join their HUMA workspace. To accept the invitation and create your password, open the link below.",
    cta: "Accept invitation",
    expires: "The link expires on {date}. If you were not expecting this email, ignore it.",
  },
  portalInvitation: {
    subject: "{company} gives you access to your HUMA portal",
    body: "{company} invited you to the HUMA employee portal, where you can see your details and request time off. To activate your access and create your password, open the link below.",
    cta: "Activate my access",
    expires: "The link expires on {date}. If you did not expect this email, ignore it.",
  },
  absenceRequest: {
    absenceFallback: "time off",
    range: "from {from} to {to}",
    oneDay: "on {from}",
    halfDay: "Includes a half day.",
    onBehalf: "You get this because you stand in for {name} on approvals.",
    pendingSubject: "{requester} requested {type} {range}",
    pendingBody:
      "{requester} requested {type} {range} at {company}. Check their balance, who else on the team is away on those dates, and decide.",
    pendingCta: "Review and decide",
    pendingNoLink: "To decide, open “My team” in your HUMA portal.",
    portalCta: "Open my portal",
    linkExpires: "The link expires on {date} and works only once.",
    reminderSubject: "Reminder: {requester} is waiting for your answer",
    reminderBody:
      "{requester} is still waiting for your answer on {type} {range}. If it is not decided soon, the request moves to the next approver.",
    approvedSubject: "Your {type} request was approved",
    approvedBody: "{decider} approved your {type} request {range}.",
    rejectedSubject: "Your {type} request was not approved",
    rejectedBody: "{decider} did not approve your {type} request {range}.",
    cancelledByHrSubject: "Your {type} request was cancelled",
    cancelledByHrBody: "HR at {company} cancelled your {type} request {range}.",
    deciderFallback: "Your approver",
    comment: "Comment: {comment}",
    noticeSubject: "{requester} reported an absence",
    noticeBody: "{requester} reported they will be away {range}. You do not need to do anything.",
    cancelledSubject: "{requester} cancelled their absence",
    cancelledBody: "{requester} cancelled their approved absence {range}.",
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
  // B5. DRAFT_LEGAL: the anonymity notice is a draft pending legal review.
  surveyInvitation: {
    subject: "{company}: your opinion on “{campaign}”",
    body: "{company} invites you to answer the survey “{campaign}”. It only takes a few minutes.",
    // DRAFT_LEGAL: pending legal review (B5).
    anonymity:
      "Your answers are anonymous: we do not store who answered what. {company} only sees results for groups of {min} people or more.",
    // DRAFT_LEGAL: identified surveys (platform flag off until the legal review).
    identified:
      "This survey is not anonymous: each response is saved with your {fields}. People at {company} with edit access to Surveys see it, once the campaign closes.",
    identifiedFields: { name: "name", position: "position", team: "team" },
    cta: "Answer the survey",
    closes: "This link is personal and works only once, until {date}. Do not share it.",
    noClose: "This link is personal and works only once. Do not share it.",
  },
  surveyReminder: {
    subject: "Reminder: “{campaign}” from {company}",
    body: "You have not answered the survey “{campaign}” from {company} yet. If you already did, ignore this email.",
    cta: "Answer the survey",
  },
  // B6: electronic acknowledgement (docs/B6-DESIGN.md §6). The code goes only in the body.
  signatureRequest: {
    subject: "{company} sent you a document to acknowledge",
    body: '{company} sent you "{document}". Open it, read it and, if you agree, confirm your acknowledgement. The link is personal: do not forward it.',
    message: "Message from {company}:",
    cta: "View document",
    expires: "The link expires on {date}.",
  },
  signatureReminder: {
    subject: 'Reminder: "{document}" is waiting for your acknowledgement',
    body: 'You have not acknowledged "{document}" from {company} yet. The link is personal: do not forward it.',
    cta: "View document",
  },
  signatureOtp: {
    subject: "Your {company} signing code",
    body: "Your code is {code}. It expires in 10 minutes.",
    ignore: "If you did not request it, ignore this email: nobody can sign without the code.",
  },
  signatureReceipt: {
    subject: 'We recorded your acknowledgement of "{document}"',
    body: "We recorded your acknowledgement on {date}. Document fingerprint (SHA-256): {sha}",
    download: "You can download the document and the record from the link for 30 days.",
    cta: "View record",
  },
  // B15: payslips (params.payslip on signature_request / signature_reminder).
  payslipRequest: {
    subject: '{company} sent you your payslip: "{document}"',
    body: '{company} sent you "{document}". Open it, check it and confirm you received it. If something is wrong (for example, it is not your payslip), say so from the same link. The link is personal: do not forward it.',
    cta: "View payslip",
  },
  payslipReminder: {
    subject: 'Reminder: confirm you received "{document}"',
    body: 'You have not confirmed you received "{document}" from {company} yet. The link is personal: do not forward it.',
    cta: "View payslip",
  },
  payslipEscalation: {
    subject: "Pending payslips in your team: {label}",
    body: 'These people in your team have not confirmed they received "{document}" yet:',
    more: "and {count} more.",
    note: "If you can, remind them to check the email from {company}.",
  },
  buddy: {
    newHireFallback: "the new hire",
    due: "due {date}",
    overdue: "overdue since {date}",
    noTasks: "You have no tasks assigned in the onboarding checklist yet.",
  },
  buddyAssigned: {
    subject: "You are {newHire}'s buddy at {company}",
    body: "{company} chose you as {newHire}'s buddy: you will support their arrival and first weeks.",
    start: "Start date: {date}.",
    position: "Position: {position}.",
    area: "Area: {area}.",
    leader: "Their leader is {leader}.",
    tasks: "Your buddy tasks:",
    kit: "The buddy kit has the resources your company prepared.",
    cta: "Open buddy kit",
    expires: "The link is personal and expires on {date}.",
  },
  buddyReminder: {
    subject: "Reminder: buddy tasks with {newHire}",
    body: "You have pending buddy tasks with {newHire} at {company}:",
  },
  // Onboarding task assigned to a person (automation onboarding_task_assigned).
  onboardingTaskAssigned: {
    subject: "You have onboarding tasks for {newHire}",
    body: "At {company} you were assigned onboarding tasks for {newHire}:",
    portal: "You can mark them as done from “My tasks” in your portal.",
    cta: "See my tasks",
  },
  // B20: onboarding check-ins (identified, never "anonymous survey") and HR mails.
  onboardingPulse: {
    subjectNewHire: "How is your onboarding at {company} going? {stage} check-in",
    subjectAbout: "Check-in about {name}'s onboarding at {company}",
    bodyNewHire:
      "{company} asks for a few minutes for a short check-in about your {stage}. Just a few questions that help us support you.",
    bodyAbout:
      "{company} asks for a few minutes for a short check-in about how {name}'s onboarding is going ({stage}).",
    // DRAFT_LEGAL: under legal review (B20 decision 1).
    noticeNewHire:
      "This check-in is not anonymous: your answers are seen by the people at {company} allowed to manage onboarding (usually HR), to support you. They are not sent to your leader or your buddy. Answering is voluntary. Do not write health data or data about other people.",
    // DRAFT_LEGAL: under legal review (B20 decision 1).
    noticeAbout:
      "This check-in is not anonymous: your answers about {name} are seen by the people at {company} allowed to manage onboarding (usually HR). They are not sent to {name}. Answering is voluntary. Do not write health data.",
    cta: "Answer the check-in",
    expires: "The link is personal and expires on {date}.",
    nameFallback: "the new hire",
    stages: {
      first_week: "first week",
      first_month: "first month",
      third_month: "third month",
    },
  },
  onboardingPulseReminder: {
    subjectNewHire: "Reminder: your {stage} check-in at {company}",
    subjectAbout: "Reminder: check-in about {name} at {company}",
    body: "You can still answer the check-in. It is voluntary and takes a couple of minutes.",
  },
  onboardingHelp: {
    subject: "{name} asked HR to get in touch",
    body: "{name} asked in their onboarding check-in for someone from HR to get in touch. We suggest reaching out today.",
    bodyNoName: "Someone asked in their onboarding check-in for someone from HR to get in touch.",
    note: "You get this notice because you subscribed to the onboarding digest at {company}.",
    cta: "Open onboarding health",
  },
  onboardingDigest: {
    subject: "Daily onboarding digest at {company}",
    intro: "This happened in {company}'s onboarding over the last 24 hours:",
    countCheckIn: "Check-ins that need attention: {count}",
    countOverdue: "People with overdue tasks: {count}",
    countNoBuddy: "People without a buddy: {count}",
    itemsTitle: "People:",
    reasons: {
      check_in: "check-in to review",
      overdue_tasks: "overdue tasks",
      no_buddy: "no buddy yet",
    },
    cta: "Open onboarding health",
    note: "You can unsubscribe from the onboarding health panel.",
  },
  securityPasskeyAdded: {
    subject: "You registered a new passkey in HUMA",
    body: "A new passkey was registered on your HUMA account: {name}.",
    bodyNoName: "A new passkey was registered on your HUMA account.",
    warning:
      'If it wasn\'t you, sign in to HUMA, delete it from My account and change your password with "Forgot password", which also deletes every passkey.',
    cta: "Go to My account",
  },
};
