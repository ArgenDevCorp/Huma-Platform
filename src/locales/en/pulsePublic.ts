export default {
  meta: {
    title: "Onboarding check-in · HUMA",
    description: "Onboarding check-in from your company.",
  },
  header: {
    greeting: "Hi, {name}",
    greetingNoName: "Hi",
    titleNewHire: "Your {stage} check-in",
    titleAbout: "Check-in about {name}: {stage}",
    expires: "You can answer until {date}",
  },
  stage: {
    first_week: "first week",
    first_month: "first month",
    third_month: "third month",
  },
  // DRAFT_LEGAL: under legal review (B20 decision 1).
  notice: {
    title: "This check-in is not anonymous",
    newHire:
      "Your answers are seen by the people at {company} allowed to manage onboarding (usually HR), to support you. They are not sent to your leader or your buddy. Answering is voluntary. Do not write health data or data about other people.",
    about:
      "Your answers about {name} are seen by the people at {company} allowed to manage onboarding (usually HR). They are not sent to {name}. Answering is voluntary. Do not write health data.",
    companyFallback: "your company",
    nameFallback: "the new hire",
    draft: "Text under legal review.",
  },
  form: {
    textWarning: "Do not include health data or data about other people.",
  },
  done: {
    title: "Thanks for answering!",
    description: "Your answers were saved. You can close this page now.",
    help: "HR will receive your request in the next few minutes.",
  },
  responded: {
    title: "You already answered this check-in",
    description: "Each link can be used only once. Thank you!",
  },
  invalid: {
    title: "This link is not valid",
    description:
      "The check-in link is not valid or has expired. If you think this is a mistake, write to your people team.",
  },
  rateLimited: {
    title: "Too many attempts",
    description: "Wait a few minutes and try again.",
  },
  error: {
    title: "We couldn't load the check-in",
    description: "There was a connection problem. Try again in a few minutes.",
    retry: "Retry",
    retrying: "Retrying…",
  },
};
