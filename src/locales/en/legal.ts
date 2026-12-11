export default {
  layout: {
    homeAriaLabel: "huma, home",
    navPrivacy: "Privacy",
    navTerms: "Terms",
    navSecurity: "Security",
    lastUpdated: "Last updated:",
    questionsPrefix: "Questions about this document? Write to us at",
  },
  privacy: {
    metaTitle: "Privacy policy",
    metaDescription: "How HUMA handles the personal data of companies and their employees.",
    title: "Privacy policy",
    intro:
      "At HUMA we work with information about people, and we treat it with that same care. Here we explain what data we process, why, how we protect it and what rights you have.",
    whoWeAre: {
      heading: "1. Who we are and what role we play",
      p1: "HUMA is a Human Resources platform for SMBs and startups. Each company that hires HUMA is the",
      controller: "data controller",
      p2: "for its employees' data; HUMA acts as",
      processor: "data processor",
      p3: ": it stores and processes the data only to provide the service and according to that company's instructions.",
    },
    dataWeProcess: {
      heading: "2. What data we process",
      usersLabel: "From the company's users",
      usersText:
        "(administrators and people with permissions): name, work email, job title and usage logs.",
      employeesLabel: "From employees",
      employeesText:
        ", depending on what the company uploads: employment data (job title, department, start date, work arrangement), personal data (ID document, date of birth, nationality, contact details), emergency contacts and employee file documents.",
      surveysLabel: "Survey responses",
      // Owner decision (2026-12-11), without a lawyer review: anonymous and identified, minimum 3.
      surveysText:
        ", which in anonymous surveys are always shown grouped and never individually. When a group has fewer than 3 responses, its results are not shown separately and are added to the company total. In identified surveys, each response is also saved with the person's name, position and/or team, and the person is clearly told so before answering (see section 4).",
      contactsLabel: "From people who contact us",
      contactsText:
        "through the website: name, email, company, country and the information in the form.",
    },
    purposes: {
      heading: "3. What we use it for",
      service:
        "Providing the service: employee files, onboarding, offboarding, documents, surveys and reports.",
      support: "Providing support, announcing important changes and billing the subscribed plan.",
      improve: "Improving the platform with aggregated, anonymized information.",
      noSale: "We do not sell personal data or use it for third-party advertising.",
    },
    // Owner decision (2026-12-11), without a lawyer review (docs/plan/PENDIENTES-USUARIO.md).
    surveys: {
      heading: "4. Anonymous and identified surveys",
      types:
        "Each survey is either anonymous or identified. The company chooses the type when launching it and cannot change it afterwards. The invited person sees which type it is before answering, in the invitation email and above the form. The automatic onboarding and exit surveys are always anonymous.",
      anonymousSees:
        "Anonymous surveys, what the company sees: only grouped results, never individual responses, one breakdown at a time (area, location or tenure, never combined) and only once the campaign closes. When a group has fewer than 3 responses, its results are not shown separately and are added to the company total. Comments are shown without any data about who wrote them, in random order.",
      anonymousDoesNotSee:
        "Anonymous surveys, what it does not see: who answered what. The response is saved without name or email, only with the day, the area, the location and a tenure band (under 1 year, 1 to 3, over 3). HUMA does not store the link between the invited person and their response, and no one at the company (administrators included) can read individual responses.",
      anonymousLimit:
        "Limit: the company does know whom it invited and to whom we sent reminders because they had not answered yet. The invitation and the response are recorded at the same moment, so HUMA does not guarantee anonymity against a forensic analysis of the database.",
      identified:
        "Identified surveys: each response is saved with the person's data that the company chose when launching it (name, position and/or team). Before answering, the person sees a prominent notice that the survey is not anonymous and which data is shared. Individual responses with that data are only visible to people at the company with edit access to Surveys (for example, HR), only once the campaign closes, and every view is recorded. Grouped results follow the same 3-response rule. Answering is optional.",
      previous:
        "Surveys launched before 12/11/2026 keep the terms they were launched with: they are anonymous and their groups need 5 or more responses.",
      roles:
        "The client company is the data controller for these responses and HUMA acts as the data processor, under Argentine Law 25,326.",
      retention:
        "Responses are kept while the company is a client and are deleted together with its data when it leaves. Invitations are kept so the same person is not invited twice.",
    },
    sharing: {
      heading: "5. Who we share it with",
      body: "Only with providers we need to operate (for example, cloud hosting and email delivery), under confidentiality agreements, or when required by a competent authority. If a provider is located outside Argentina, we require adequate levels of protection.",
    },
    retention: {
      heading: "6. How long we keep it",
      body: "For as long as the company keeps its account active. When the service ends, the company can export its information; we then delete it within 90 days, except for anything we must retain due to legal obligations.",
    },
    rights: {
      heading: "7. Your rights",
      body: "Under Personal Data Protection Law 25,326, you may request access to, rectification, updating or deletion of your data. If you are an employee of a client company, we recommend contacting your company first; you can also write to us at",
      authority:
        "The Agency for Access to Public Information, as the supervisory authority for Law 25,326, handles complaints and claims regarding non-compliance with personal data protection regulations.",
    },
    changes: {
      heading: "8. Changes",
      body: "If we change this policy, we will update the date above and notify client companies in advance when the change is significant.",
    },
  },
  security: {
    metaTitle: "Security",
    metaDescription: "How HUMA protects the information of companies and their teams.",
    title: "Security",
    intro: "Information about a team is sensitive. These are the practices we use to protect it.",
    access: {
      heading: "Permission-based access",
      perModule: "Each company defines who can view or edit each module, person by person.",
      staff:
        "The HUMA team accesses data only through an identified user account and only to provide support.",
      surveys: "Survey results are not shown for groups of fewer than 5 responses.",
      // DRAFT_LEGAL: pendiente de revisión legal (B5).
      surveysDraft:
        "DRAFT — pending legal review. Survey responses are anonymous: we do not store who answered what. The company only sees results for groups of 5 people or more, and comments without any data about who wrote them.",
    },
    data: {
      heading: "Protected data",
      encryption: "All communication with the platform is encrypted (HTTPS).",
      isolation: "Each company's information is kept separate from that of other companies.",
      backups:
        "We make regular backups so that information can be recovered in the event of an incident.",
    },
    practices: {
      heading: "Best practices for your team",
      passwords: "Use long, unique passwords and don't share them.",
      reviewAccess:
        "Periodically review who has access in Administration and remove access that is no longer needed.",
      signOut: "Sign out on shared computers.",
    },
    report: {
      heading: "If you notice something unusual",
      before:
        "If you detect access you don't recognize or a potential vulnerability, write to us at",
      after: ". We review it as a priority and let you know what we did.",
    },
  },
  terms: {
    metaTitle: "Terms and conditions",
    metaDescription: "Terms of use of the HUMA platform.",
    title: "Terms and conditions",
    intro:
      "These terms govern the use of HUMA by the companies that subscribe to the service and by the people who use it on their behalf. By using the platform, you accept them.",
    service: {
      heading: "1. The service",
      body: "HUMA is a cloud platform for managing Human Resources processes: payroll, employee files, onboarding, offboarding, documents, calendars, surveys, templates and reports. We may add, improve or change features to improve the service.",
    },
    accounts: {
      heading: "2. Accounts and access",
      access:
        "The company defines who has access and with which permissions, within the limits of its plan.",
      password:
        "Each person is responsible for safeguarding their password and not sharing their access.",
      data: "The company is responsible for ensuring that the information it uploads is accurate and that it has the consent or legal basis to upload its employees' data.",
    },
    billing: {
      heading: "3. Plans, pricing and billing",
      plans:
        "Plans (Esencial, Pro and HUMA+) are charged per active employee, with a monthly minimum per plan. They are charged monthly, on the same day the company signed up, to the registered payment method; they can also be paid annually (equivalent to 10 months).",
      setup:
        "Esencial and Pro have a one-time setup fee of USD 250, waived with annual payment. It is included in HUMA+.",
      enterprise: "For more than 200 employees there is the Enterprise plan, with volume pricing.",
      upgrade:
        "When upgrading, the change takes effect immediately and the prorated difference for the remaining days of the month is charged.",
      downgrade:
        "When downgrading, the change applies at the next charge; the current month is not refunded.",
      currency:
        "Prices are expressed in US dollars; the local currency equivalent is approximate and depends on that day's exchange rate.",
    },
    acceptableUse: {
      heading: "4. Acceptable use",
      body: "HUMA may not be used for illegal purposes, to upload inappropriate information, to attempt to access other companies' data, or to disrupt the operation of the platform.",
      // DRAFT_LEGAL: pendiente de revisión legal (B5).
      noReidentificationDraft:
        "DRAFT — pending legal review. The client company agrees not to attempt to identify who an anonymous survey response belongs to, whether by technical means or by asking people.",
    },
    ownership: {
      heading: "5. Ownership of information",
      body: "The information the company uploads belongs to the company. HUMA only uses it to provide the service, as explained in the Privacy policy. The HUMA brand, software and content belong to HUMA.",
    },
    cancellation: {
      heading: "6. Cancellation",
      body: "The company may cancel the service at any time; access remains until the end of the month already paid. Before cancelling, it can export its information.",
    },
    liability: {
      heading: "7. Liability",
      body: "We work to keep HUMA available and running well, but we cannot guarantee that the service will be free of interruptions. HUMA does not replace the company's legal, accounting or employment advice.",
    },
    contact: {
      heading: "8. Contact and governing law",
      body: "These terms are governed by the laws of the Argentine Republic. For any questions, write to us at",
    },
  },
};
