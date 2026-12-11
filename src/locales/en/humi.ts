export default {
  menu: {
    other: "Other",
    back: "See sections",
    prompt: "Which section would you like help with?",
  },
  greeting:
    "Hi, I'm Humi! I hope you're having a great day. How can I help you? Choose the section you'd like help with:",
  otherPrompt: "OK! Tell me what I can help you with. Write it in your own words.",
  goTo: "Go to {section}",
  goToAccount: "Go to My account",
  sectionPrompt: "{intro} What can I help you with?",
  taskHeading: "{title}, step by step:",
  smallTalk: {
    greeting: "Hi! 😊 Tell me what you need or choose a section.",
    thanks: "You're welcome! If you need anything else, I'm here. 💜",
    about:
      "I'm Humi, HUMA's assistant. I explain step by step how to do anything on the platform and take you to the right section.",
    headcount:
      "There are {active} people on the payroll today{leavingNote} and {upcoming} upcoming hires.",
    headcountLeaving: " ({leaving} being offboarded)",
    headcountNoData: "You can see the total number of people in Payroll.",
    goToPayroll: "Go to Payroll",
    goToPeople: "Go to People",
    goToAnalytics: "Go to Analytics",
    support:
      "Let me connect you with the HUMA team: write to us at {email} explaining what happened and we'll get back to you shortly.",
  },
  fallback:
    "Hmm, I don't know that one yet 🙈. Write to the HUMA team at {email} and they'll help you with it.",
  chat: {
    dialogLabel: "Chat with Humi",
    subtitle: "HUMA assistant · replies instantly",
    close: "Close chat",
    typing: "Humi is typing",
    placeholder: "Type your question…",
    inputLabel: "Your question for Humi",
    send: "Send",
    openBubble: "Open chat with Humi",
    closeBubble: "Close chat with Humi",
    mailSubject: "Question from HUMA",
  },
  hireSteps: {
    s1: 'Go to Payroll and click "Add new employee" (or, in Records, "Create new record").',
    s2: 'Complete the 5 steps: Job details, Personal details, Emergency contact, Documents and Review. Move forward with "Next".',
    s3: 'If you want the person to enter their own details, check "Let the employee complete their personal details" and send them the pre-boarding link.',
    s4: 'In Review, leave "Start onboarding on save" checked if you want to kick off their checklist right away.',
    s5: 'Click "Hire employee". If you are missing information, use "Save draft": it stays under "Draft hires" in Payroll and Records so you can pick it up later.',
  },
  guide: {
    start: {
      label: "Getting started",
      intro: "Here's how to find your way around HUMA.",
      tasks: {
        navigate: {
          title: "Find my way around HUMA",
          steps: {
            s1: "Use the menu on the left: each item is a section (Overview, Onboarding, Payroll, Records, etc.). The one you're viewing is highlighted in lime.",
            s2: "Overview is your home page: it shows the key numbers and shortcuts to every module.",
            s3: "From almost any table you can click a person's name to go straight to their record.",
            s4: "And if you can't find something, just ask me: I'll take you there with a button. 😉",
          },
          tip: "You can reorder or hide menu sections from My account → Customize menu.",
        },
        notifications: {
          title: "See my notifications",
          steps: {
            s1: "Click the bell at the top right.",
            s2: "It shows pending onboarding tasks, signed documents, hires and exits.",
            s3: "Click a notification to go straight to where you need to act.",
          },
        },
        logout: {
          title: "Log out",
          steps: {
            s1: 'Click "Log out" at the top right, next to the bell.',
          },
        },
      },
    },
    overview: {
      label: "Home",
      intro: "Home shows your team's news for the week.",
      tasks: {
        read: {
          title: "Understand Home",
          steps: {
            s1: "At the top it greets you by name and tells you how many updates there are this week.",
            s2: "On the left, what needs handling: upcoming hires (people about to start onboarding) and exits planned for the week.",
            s3: "On the right, birthdays, work anniversaries and the week's events.",
            s4: "Click any update to go straight there: the calendar, the person's record, their onboarding or their exit.",
          },
        },
      },
    },
    onboarding: {
      label: "Onboarding",
      intro: "In Onboarding you guide each new hire with a checklist organized by phases.",
      tasks: {
        hire: {
          title: "Hire a new person",
        },
        follow: {
          title: "Track someone's onboarding",
          steps: {
            s1: "Go to Onboarding.",
            s2: 'Under "Employees in onboarding", choose the person: you\'ll see their "Next action".',
            s3: 'Below is their "Onboarding checklist" by phase. Check off each task once it\'s done.',
            s4: "Pending tasks also show up in the notifications bell.",
          },
        },
        editChecklist: {
          title: "Add or edit tasks and phases",
          steps: {
            s1: 'In Onboarding, scroll down to "Onboarding checklist".',
            s2: 'Click "New task" and fill in the name, responsible area, responsible person (optional) and due date.',
            s3: 'With "New phase" you create a new stage; give it a name and click "Create".',
            s4: 'Each task or phase has "Edit", arrows to move it up or down, "Hide" and the trash can to delete it.',
          },
        },
        preboarding: {
          title: "Send the pre-boarding link",
          steps: {
            s1: 'Go to Onboarding and choose the person under "Employees in onboarding".',
            s2: 'Click "Pre-boarding link": the link is generated and copied automatically.',
            s3: "Paste it into an email or WhatsApp message.",
            s4: "The person fills in their details and uploads their documents before day one; everything is saved to their record.",
          },
        },
        startUpcoming: {
          title: "Start onboarding for an upcoming hire",
          steps: {
            s1: 'Go to Payroll and open the "Upcoming hires" tab.',
            s2: 'In the person\'s row, click "Start onboarding" and confirm.',
            s3: "From then on they appear in Onboarding with their checklist.",
          },
        },
      },
    },
    payroll: {
      peopleLabel: "People: list",
      peopleIntro:
        "People has the list of everyone: current, upcoming hires, exits, history and all.",
      label: "Payroll",
      intro: "Payroll lists everyone: current employees, upcoming hires, exits and history.",
      tasks: {
        search: {
          title: "Search and filter employees",
          steps: {
            s1: 'Go to Payroll and choose a tab: "Current employees", "Upcoming hires", "Exits" or "Employee history".',
            s2: 'Type in "Search employees…" (it searches every field).',
            s3: 'Use the Area, Position, Country and Work mode filters. "Clear filters" removes them.',
            s4: "Click a column header to sort, and a person's name to open their record.",
          },
        },
        hire: {
          title: "Add an employee",
        },
        offboard: {
          title: "Offboard someone",
          steps: {
            s1: 'Go to Payroll, "Current employees" tab, and find the person.',
            s2: 'In their row, click "Offboard".',
            s3: "Fill in the exit date, exit type, reason, personal email and whether they are eligible for rehire.",
            s4: 'Confirm: they are marked "Offboarding in progress" and their exit checklist appears in Offboarding.',
          },
        },
        cancelExit: {
          title: "Cancel an exit",
          steps: {
            s1: 'Go to Payroll and find the person (shown as "Offboarding in progress").',
            s2: 'Click "Cancel exit" and confirm.',
            s3: "They are active again. You can also do this from Offboarding.",
          },
        },
        reactivate: {
          title: "Reactivate someone who left",
          steps: {
            s1: 'Go to Payroll and open the "Exits" tab.',
            s2: 'In the person\'s row, click "Reactivate" and confirm.',
            s3: 'They go back to "Current employees".',
          },
        },
        csv: {
          title: "Download the payroll as CSV",
          steps: {
            s1: "Go to Payroll and apply any filters you want (the download respects them).",
            s2: 'Click "Download CSV". It opens fine in Excel or Google Sheets.',
          },
        },
      },
    },
    records: {
      peopleLabel: "People: records",
      peopleIntro: "In People you open each person profile, with their records and documents.",
      label: "Records",
      intro: "Records holds each person's profile and documents.",
      tasks: {
        view: {
          title: "View a person's record",
          steps: {
            s1: "Go to Records and search by name, employee number or area (or filter by Area, Hire year and Country).",
            s2: 'In the row, click "View".',
            s3: 'Their personal details, emergency contact and the "Document manager" with their folders expand.',
          },
        },
        upload: {
          title: "Upload a document",
          steps: {
            s1: 'Go to Records and, in the person\'s row, click "Upload file".',
            s2: "Choose the file (PDF, image or document) and give it a name.",
            s3: 'Choose the record folder and click "Continue" / "Upload to record".',
          },
          tip: "Files are stored in this browser.",
        },
        folder: {
          title: "Create a folder",
          steps: {
            s1: 'In Records, click "View" on the person.',
            s2: 'In "Document manager", click "Create folder".',
            s3: 'Type the name (for example "Certifications") and confirm.',
          },
        },
        files: {
          title: "View or download documents",
          steps: {
            s1: 'In Records, click "View" on the person and open the "Document manager".',
            s2: 'On each document, use "View" to open it or "Download" to save it.',
          },
        },
        sheet: {
          title: "Download the full profile",
          steps: {
            s1: 'In Records, in the person\'s row, click "Download".',
            s2: "You get a profile with their details and the list of documents. To turn it into a PDF, open it and use Print → Save as PDF.",
          },
        },
      },
    },
    documents: {
      label: "Documents",
      intro: "In Documents you send documents for signature and track their status.",
      tasks: {
        send: {
          title: "Send a document for signature",
          steps: {
            s1: 'Go to Documents and click "New document".',
            s2: 'Click "Upload PDF" and check the document name.',
            s3: 'Choose the "Record category": once signed, it is filed in that folder.',
            s4: "Search for and choose the recipients (you can pick several).",
            s5: 'Optionally set a due date and a message, then click "Send for signature".',
          },
        },
        track: {
          title: "Track pending signatures",
          steps: {
            s1: "Go to Documents: at the top you see the total, pending, signed and expired.",
            s2: 'Use the "Pending" and "Signed" tabs, the search box and the type filter.',
          },
        },
        remind: {
          title: "Send a reminder",
          steps: {
            s1: 'In Documents, "Pending" tab, find the document.',
            s2: 'Click "Resend": the reminder date is recorded.',
          },
        },
        signed: {
          title: "Mark as signed or cancel",
          steps: {
            s1: "In Documents, find the pending document.",
            s2: '"Mark as signed" moves it to Signed and files it automatically in the person\'s record.',
            s3: '"Cancel" voids the request.',
          },
        },
      },
    },
    offboarding: {
      label: "Offboarding",
      intro: "In Offboarding you manage exits with a checklist organized by phases.",
      tasks: {
        start: {
          title: "Start an exit",
          steps: {
            s1: 'Exits are started from Payroll: in the person\'s row, click "Offboard".',
            s2: "Fill in the date, type, reason and rehire eligibility, then confirm.",
            s3: "The person appears in Offboarding with their exit checklist.",
          },
        },
        follow: {
          title: "Track an exit",
          steps: {
            s1: "Go to Offboarding.",
            s2: 'Under "Employees in offboarding", choose the person and check their "Next action".',
            s3: 'In the "Offboarding checklist", check off each task once it\'s done.',
          },
        },
        editChecklist: {
          title: "Edit tasks and phases",
          steps: {
            s1: 'In Offboarding, scroll down to "Offboarding checklist".',
            s2: '"New task": choose the phase, name, responsible area and due date.',
            s3: '"New phase": a name and optional description, then "Create phase".',
            s4: 'Each task has "Assign", "Edit", hide, arrows to reorder and delete.',
          },
        },
        cancel: {
          title: "Cancel an exit",
          steps: {
            s1: "In Offboarding, choose the person.",
            s2: 'Click "Cancel exit" and confirm with "Yes, cancel exit". They are active again.',
          },
        },
      },
    },
    calendar: {
      label: "Calendars",
      intro: "In Calendars you see birthdays, anniversaries, hires, exits and company events.",
      tasks: {
        browse: {
          title: "See the month's events",
          steps: {
            s1: 'Go to Calendars. Change the month with the arrows or the selector; "Today" takes you back to the current day.',
            s2: "Use the categories (Birthday, Anniversary, Hires, Exit, Company event…) to show or hide event types.",
            s3: 'On the right you have "Upcoming events" and "Events this month".',
          },
        },
        add: {
          title: "Add an event",
          steps: {
            s1: 'Click "Add event" (or click a day on the calendar).',
            s2: "Fill in the title, duration, type and, optionally, the team.",
            s3: 'Click "Save".',
          },
        },
        edit: {
          title: "Edit or delete an event",
          steps: {
            s1: "Click the event on the calendar.",
            s2: 'Change what you need and click "Save", or "Delete" to remove it.',
          },
        },
        greet: {
          title: "Send a greeting",
          steps: {
            s1: "Click a birthday, anniversary, hire or exit on the calendar.",
            s1List:
              'Find the birthday, anniversary, hire or exit in "Upcoming events" or "Events this month", next to the calendar.',
            s2: 'Use "Send greeting", "Send welcome" or "Send farewell": Gmail opens with the email already written.',
          },
        },
      },
    },
    analytics: {
      label: "Analytics",
      intro: "In Analytics you have your team's metrics, calculated from Payroll data.",
      tasks: {
        read: {
          title: "Read the metrics",
          steps: {
            s1: "At the top there are 8 metrics: headcount, hires, exits, turnover, net change, tenure, time to exit and onboarding completion.",
            s2: "Each one shows the change versus the previous period or month and versus the previous year.",
            s3: "Further down, charts for turnover, exits, hires and team composition (area, country, age, gender, work mode).",
          },
        },
        filter: {
          title: "Filter by period or area",
          steps: {
            s1: "Choose Month and Year at the top to set the period.",
            s2: 'To narrow it down, use "From" and "To".',
            s3: "With Area you see everything for that team only.",
          },
        },
        download: {
          title: "Download the summary",
          steps: {
            s1: "Apply the filters you want.",
            s2: 'Click "Download full summary".',
            s3: 'Choose PDF (the page with all the charts) or CSV (metrics and tables) and click "Download".',
          },
        },
      },
    },
    surveys: {
      label: "Surveys",
      intro: "In Surveys you launch surveys to your team and track the results.",
      tasks: {
        launch: {
          title: "Launch a survey",
          steps: {
            s1: "Go to Surveys and find the template you want to use.",
            s2: 'Click "Use".',
            s3: "Enter a name for this edition, choose the recipients (the whole company or an area) and the closing date.",
            s4: 'Click "Launch survey". It moves to "In progress".',
            s3Real:
              "Enter a name for this edition, choose the recipients (the whole company, areas, locations or recent hires), the closing date and the reminders. You'll see how many people are left out because they have no work email.",
            s4Real:
              'Click "Launch campaign". Each person gets a personal link by email to answer without signing in.',
          },
        },
        create: {
          title: "Create your own survey",
          steps: {
            s1: 'In Surveys, click "Create new survey" (or "Edit" on an existing one).',
            s2: "Fill in the name, category and description.",
            s3: 'Add the questions and click "Save changes".',
          },
        },
        close: {
          title: "Track or close a survey",
          steps: {
            s1: 'In Surveys, check the "In progress" list.',
            s2: 'Click "Close survey" to end it before the date. It moves to "Completed".',
            s2Real:
              'In "Campaigns" you see how many people responded. Click "Close now" to end it before the date (it also closes on its own when it expires).',
          },
        },
        results: {
          title: "View results",
          steps: {
            s1: 'In Surveys, click "View" on a survey, or check the results section.',
            s2: "You see participation by area, metrics, trends and a suggested action plan.",
            s2Real:
              "Results appear when the campaign closes: metrics, breakdowns by area, location or tenure, comments and a suggested action plan. Groups with fewer than 3 responses are not shown.",
          },
          tip: "For now, the engagement results are sample data.",
          tipReal:
            "In anonymous surveys no one at the company can see who answered what. In identified ones, people with edit access to Surveys see the name, position or team chosen at launch, and respondents are told before answering.",
        },
      },
    },
    templates: {
      label: "Templates",
      intro: "In Templates you have ready-to-use emails with data that fills in automatically.",
      tasks: {
        use: {
          title: "Send an email with a template",
          steps: {
            s1: 'Go to Templates and click "Use" on the one you want.',
            s2: "Choose the employee (and the date, if the template asks for it). The variables are filled in with their data.",
            s3: 'Click "Open in Gmail" to send it, or "Copy text" to paste it wherever you like.',
          },
        },
        create: {
          title: "Create a template",
          steps: {
            s1: 'In Templates, click "+ New template".',
            s2: 'Choose: "Create new template", "Use a previous template" or "Use a HUMA model".',
            s3: "Fill in the name, subject and body. Add variables (like the name) and check the preview.",
            s4: 'Click "Save changes".',
          },
        },
        edit: {
          title: "Edit or delete a template",
          steps: {
            s1: "In Templates, find the template.",
            s2: '"Edit" to change it and "Save changes"; "Delete" to remove it (asks for confirmation).',
          },
        },
      },
    },
    admin: {
      label: "Administration",
      intro: "In Administration you manage who can access HUMA, their permissions and your plan.",
      tasks: {
        invite: {
          title: "Invite someone",
          steps: {
            s1: "Go to Administration.",
            s2: 'Click "Add administrator" (full access) or "Add employee with permissions" (access to some modules).',
            s3: 'Fill in first and last name, work email and position, then click "Send invitation".',
          },
          tip: "The number of administrators depends on your plan; leaders with permissions are unlimited.",
        },
        permissions: {
          title: "Change permissions",
          steps: {
            s1: "In Administration, click the pencil next to the person.",
            s2: 'Under "Permissions by module", choose what they can view or edit.',
            s3: 'Click "Save permissions".',
          },
        },
        remove: {
          title: "Remove access",
          steps: {
            s1: "In Administration, click the trash can next to the person and confirm.",
          },
        },
        plan: {
          title: "Change plan",
          steps: {
            s1: 'In Administration, scroll down to "Available plans" (or click "Change plan").',
            s2: "There are three: Essential, Pro and HUMA+. You pay per active employee, with a minimum per plan, and they differ in features and number of administrators.",
            s3: 'Click "Choose plan" on the one you want: the change is immediate.',
          },
        },
      },
    },
    settings: {
      label: "Settings",
      intro:
        "In My account you choose your theme, language and menu; in Settings, the configuration of the company and each module.",
      tasks: {
        theme: {
          title: "Light or dark mode",
          steps: {
            s1: "Go to My account (top right) → Appearance.",
            s2: 'Choose "Light mode" or "Dark mode". It applies instantly.',
          },
        },
        language: {
          title: "Change the language",
          steps: {
            s1: "Go to My account (top right) → Language.",
            s2: "Choose Español or English.",
          },
        },
        menu: {
          title: "Customize the menu",
          steps: {
            s1: "Go to My account → Customize menu.",
            s2: "Drag the items to change their order and use the toggle to show or hide each section.",
            s3: '"Restore order" puts everything back as it was.',
          },
        },
        brand: {
          title: "Company name and logo",
          steps: {
            s1: "Go to Settings → Company (owners and administrators only).",
            s2: 'Under "Display name", type the name shown in the menu and in emails.',
            s3: 'Under "Logo", click "Upload logo" (PNG, JPG or WEBP up to 512 KB).',
          },
        },
      },
    },
  },
};
