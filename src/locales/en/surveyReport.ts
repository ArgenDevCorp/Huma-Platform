export default {
  answers: {
    unfavorable: "Unfavorable",
    neutral: "Neutral",
    favorable: "Favorable",
    unfavorableRange: "Unfavorable (1–2)",
    neutralRange: "Neutral (3)",
    favorableRange: "Favorable (4–5)",
  },
  printHint: 'Choose "Save as PDF" in the print dialog.',
  csvFileSuffix: "responses",
  csvDownloaded: "Responses downloaded as CSV",
  header: {
    eyebrow: "Smart summary",
    subtitle: "{area} · closed on {date} · {count} questions",
    downloadCsv: "Responses CSV",
    downloadPdf: "Download PDF",
    overallFavorability: "Overall favorability",
    vsPrevious: "{delta} pp vs. {name}",
    scoreExplanation:
      "Share of 4 or 5 answers on scale questions. 75% or more is solid; below 60% is a priority.",
  },
  insightsSection: {
    title: "What the data says",
    hint: "Calculated from {count} responses.",
  },
  byDimension: {
    title: "Results by dimension",
    hint: "Favorability of each topic, from highest to lowest.",
  },
  npsSection: {
    enpsTitle: "eNPS · employer recommendation",
    npsTitle: "NPS · course recommendation",
    hint: "Promoters (9–10) minus detractors (0–6).",
    detractors: "Detractors",
    passives: "Passives",
    promoters: "Promoters",
    breakdown: "{detractors}% detractors · {passives}% passives · {promoters}% promoters",
  },
  yesNo: { answeredYes: "answered yes" },
  tenureSection: {
    title: "By tenure",
    hint: "Groups with fewer than {min} responses are not shown.",
  },
  byQuestion: {
    title: "Results by question",
    hint: "Distribution of answers for each statement.",
    mean: "· avg. {mean}",
  },
  heatmap: {
    title: "Heatmap by area",
    hint: "Favorability by area and dimension. Lime: strength (75%+) · light blue: watch (60–74%) · pink: focus (<60%). Areas with fewer than {min} responses are hidden to protect anonymity.",
    area: "Area",
    participation: "Particip.",
    overall: "Overall",
  },
  trend: {
    title: "Trend",
    hint: "Previous editions of the same survey.",
    favorability: "Favorability",
    participation: "Participation",
  },
  commentsSection: {
    title: "What people said",
    hint: "The most frequent topics in open-ended answers.",
    count: "{count} comments",
  },
  planSection: {
    title: "Suggested action plan",
    hint: "Based on the dimensions and areas with the lowest favorability.",
    closingTag: "Closing the loop",
  },
  demoFootnote:
    "Demo responses generated from the payroll · results are calculated from those responses.",
  tenure: {
    underOneYear: "Less than 1 year",
    oneToThreeYears: "1 to 3 years",
    overThreeYears: "More than 3 years",
  },
  status: {
    solid: "Solid",
    watch: "Needs attention",
    priority: "Priority",
  },
  kpis: {
    participation: "Participation",
    participationHint: "{responses} of {invited} people",
    favorability: "Favorability",
    favorabilityHint: "{neutral}% neutral · {unfavorable}% unfavorable",
    enps: "eNPS",
    courseNps: "Course NPS",
    npsHint: "{promoters}% promoters · {detractors}% detractors",
    intentToApply: "Intent to apply",
    intentToApplyHint: "Feel able to apply it",
    wouldJoinAgain: "Would attend again",
    wouldTakeAgain: "Would take it again",
    responsesHint: "{count} responses",
    average: "Average",
    averageHint: "out of 5 points",
  },
  insights: {
    strength: "The main strength is {name}: {fav}% favorable responses.",
    concern: "The biggest concern is {name}: {fav}% favorable and {unf}% unfavorable.",
    lowestStatement: "The statement with the lowest agreement is “{text}” ({fav}% favorable).",
    lowArea:
      "{name} ({responses} responses) is {gap} pp below average ({fav}% vs. {overall}%){detail}.",
    lowAreaDetail: ", especially in {dim} ({value}%)",
    npsRead: {
      veryGood: "very good",
      positive: "positive",
      neutral: "neutral",
      negative: "negative",
    },
    enpsSubject: "The eNPS",
    npsSubject: "The course NPS",
    nps: "{subject} is {score} ({read}): {promoters}% promoters and {detractors}% detractors.",
    tenureGap:
      "People with {high} of tenure respond {gap} pp more favorably than those with {low}.",
    lowParticipation:
      "Participation was {participation}%, but in {area} it was {areaParticipation}%: consider stepping up outreach there.",
    comparison: "Compared with “{name}”, favorability {change}{up}{down}.",
    rose: "rose {delta} pp",
    fell: "fell {delta} pp",
    unchanged: "held steady",
    dimImproved: "; {name} improved {delta} pp",
    dimDropped: " and {name} dropped {delta} pp",
  },
  plan: {
    focus: "{name} · {fav}% favorable",
    fallbackAction: "Run interviews to understand what is behind the {name} result.",
    areaAction:
      "Review the results with the {area} leader and agree on 1 or 2 actions on {dim}, with a 60-day follow-up.",
    closing:
      "Share these results with everyone who responded within the next 2 weeks, along with the commitments made.",
  },
  actions: {
    recognition:
      "Set up a recognition ritual: a biweekly slot to highlight achievements and an open peer-to-peer thank-you channel.",
    compensation:
      "Review pay competitiveness against market data and clearly communicate how adjustments are decided.",
    communication:
      "Publish a monthly news digest and add a quarterly open session with leadership.",
    leadership:
      "Ensure biweekly 1:1s between leaders and their teams, and offer leaders feedback training.",
    development: "Define individual development plans and make career paths visible in every area.",
    balance:
      "Agree on disconnection rules (no messages after hours) and review workload peaks at month-end close.",
    wellbeing: "Identify sources of stress with leaders and add concrete wellbeing initiatives.",
    workload: "Review priorities and capacity with each leader to balance the team's workload.",
    resources: "Survey pending tools and access requests and resolve them by a committed date.",
    workingConditions: "Assess equipment and space needs, and put together a renewal plan.",
    collaboration: "Create cross-area work opportunities with shared goals.",
    engagement:
      "Connect each team's work to the company's purpose and goals at every all-hands meeting.",
    roleClarity: "Review each person's role priorities and expectations with them, in writing.",
    psychologicalSafety:
      "Train leaders to create spaces where problems can be raised without fear.",
    flexibility: "Review the flexible hours and remote work policy based on each area's needs.",
    culture:
      "Translate values into concrete behaviors and recognize them when they show up day to day.",
    belonging: "Strengthen team rituals and the integration of remote workers.",
    inclusion: "Build a diversity plan with clear goals and unconscious bias training.",
    equity: "Make promotion and opportunity allocation criteria transparent.",
    satisfaction:
      "Use interviews to explore which tasks are least satisfying and how to redesign them.",
    relevance: "Tailor the content to real cases from each area before the next edition.",
    facilitator: "Give trainers a facilitation guide and feedback from this edition.",
    pace: "Split the course into shorter sessions and add practice time.",
    materials: "Share the materials and exercises for reference after the course.",
    application:
      "Agree with each leader on a concrete task to apply what was learned within the next 30 days.",
    impact: "Measure the change in concrete indicators with leaders after 90 days.",
    preboarding: "Send the pre-boarding link with the first-week agenda before the start date.",
    overallExperience: "Keep the format and review the lowest-scoring items for the next edition.",
    organization:
      "Choose a venue with better capacity and accessibility, and share logistics well in advance.",
    catering:
      "Ask for dietary preferences at registration and ensure vegetarian and gluten-free options.",
    dateAndTime: "Confirm the date well in advance and consider holding it during working hours.",
    integration: "Add activities that help people from different areas mix.",
    goals: "Communicate the goals of the event before it takes place.",
    content: "Design activities connected to the team's real challenges.",
    results: "Close each session with agreements, owners and dates, and review them after 30 days.",
  },
  csv: {
    response: "Response",
    area: "Area",
    tenureMonths: "Tenure (months)",
    yes: "Yes",
    no: "No",
  },
};
