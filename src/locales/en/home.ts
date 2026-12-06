export default {
  intlLocale: "en-US",
  meta: {
    title: "Home",
    description:
      "Your team's news for the week: upcoming hires, exits, birthdays, anniversaries and events.",
  },
  greeting: "Hi,",
  intro: "Here's what's happening this week.",
  newsCount_one: "{count} update",
  newsCount_other: "{count} updates",
  todayCount: "{count} today",
  showLess: "Show less",
  showMore: "Show {count} more",
  categories: {
    holidays: {
      title: "Holidays",
      hint: "and non-working days this week",
      empty: "No holidays this week.",
      all: "See calendar",
    },
    hires: {
      title: "Upcoming hires",
      hint: "about to start onboarding · next {weeks} weeks",
      empty: "No hires on the way.",
      all: "View onboarding",
    },
    exits: {
      title: "Exits",
      hint: "planned for this week",
      empty: "No exits planned this week.",
      all: "View offboarding",
    },
    birthdays: {
      title: "Birthdays",
      hint: "this week",
      empty: "No birthdays this week.",
      all: "View calendar",
    },
    anniversaries: {
      title: "Anniversaries",
      hint: "this week",
      empty: "No anniversaries this week.",
      all: "View calendar",
    },
    events: {
      title: "Events",
      hint: "this week",
      empty: "No company events this week.",
      all: "View calendar",
    },
  },
  week: {
    sameMonth: "Week of {month} {start}–{end}",
    crossMonth: "Week of {startMonth} {start} – {endMonth} {end}",
  },
  day: {
    today: "Today",
    tomorrow: "Tomorrow",
    yesterday: "Yesterday",
    weekday: "{weekday} {day}",
  },
  news: {
    holiday: "Holiday",
    nonWorking: "Non-working day",
    provisional: "provisional",
    birthday: "Birthday · {team}",
    anniversary_one: "{count} year at the company · {team}",
    anniversary_other: "{count} years at the company · {team}",
    wholeCompany: "Whole company",
    hire: "Starts on {date} · {role} · {dept}",
    exit: "Last day · {role} · {dept}",
  },
};
