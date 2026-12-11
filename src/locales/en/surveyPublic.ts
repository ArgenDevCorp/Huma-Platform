export default {
  meta: {
    title: "Survey · HUMA",
    description: "Survey from your company.",
  },
  error: {
    title: "We couldn't load the survey",
    description: "There was a connection problem. Try again in a few minutes.",
    retry: "Retry",
    retrying: "Retrying…",
  },
  invalid: {
    title: "This link is not valid",
    description:
      "The survey link is not valid or has expired. If you think this is a mistake, ask your people team for a new one.",
  },
  responded: {
    title: "You already answered this survey",
    description: "Each link can only be used once. Thanks for taking part!",
  },
  closed: {
    title: "The survey is closed",
    description: "The response window has ended. Thanks anyway!",
  },
  notOpen: {
    title: "The survey is not open yet",
    description: "You can answer from {date}",
    descriptionNoDate: "You can answer once it opens. Come back to this link later.",
  },
  rateLimited: {
    title: "Too many attempts",
    description: "Wait a few minutes and try again.",
  },
  done: {
    title: "Thanks for answering!",
    description:
      "Your answer was saved without any data that identifies you. You can close this page now.",
    descriptionIdentified:
      "Your answer was saved with your {fields}, as we told you before you answered. You can close this page now.",
  },
  form: {
    closesAt: "You can answer until {date}",
    requiredHint: "Questions marked with * are required.",
    required: "Required",
    general: "General questions",
    submit: "Submit answers",
    submitting: "Submitting…",
    missing_one: "{count} required question is still unanswered.",
    missing_other: "{count} required questions are still unanswered.",
    invalidAnswers: "Some answers are not valid. Check them and submit again.",
    submitError: "We couldn't submit your answers. Please try again.",
    yes: "Yes",
    no: "No",
    scaleLow: "Strongly disagree",
    scaleHigh: "Strongly agree",
    npsLow: "Not at all likely",
    npsHigh: "Extremely likely",
    textPlaceholder: "Write your answer (optional)",
    charCount: "{count} / {max}",
    textWarning: "Don't include your name or anything that identifies you.",
    textWarningIdentified: "Don't write health details or information about other people.",
  },
  // Approved by owner decision (2026-12-11), without a lawyer review.
  anonymity: {
    title: "Your answer is anonymous",
    body: "We don't store who answered what: your answer is saved without your name or email, only with the day, your department, your location and a tenure range. Your company only sees grouped results of {min} people or more, and comments without any of your data. Your company does know whom it invited and whether you already answered, so it doesn't send you reminders.",
    limit:
      "HUMA does not store the link between your invitation and your answer, but cannot guarantee anonymity against a forensic technical analysis of the database.",
  },
  // Identified surveys (platform flag survey_privacy_v2): notice before answering.
  identified: {
    title: "This survey is NOT anonymous",
    sharedLabel: "Shared with your answer:",
    body: "{company} chose an identified survey: each response is saved with your {fields}. People at {company} with edit access to Surveys see it, once the campaign closes. Answering is optional.",
    note: "Don't write health data or data about other people.",
  },
};
