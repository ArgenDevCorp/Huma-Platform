export const kpis = {
  totalHires: 142,
  totalExits: 38,
  turnoverRate: 8.4,
  topTurnoverDept: "Sales",
  satisfaction: 4.3,
  newHiresThisMonth: 17,
};

export const hiringTrend = [
  { month: "Jan", hires: 8, exits: 3 },
  { month: "Feb", hires: 12, exits: 4 },
  { month: "Mar", hires: 15, exits: 5 },
  { month: "Apr", hires: 10, exits: 6 },
  { month: "May", hires: 18, exits: 4 },
  { month: "Jun", hires: 14, exits: 3 },
  { month: "Jul", hires: 20, exits: 5 },
  { month: "Aug", hires: 17, exits: 4 },
  { month: "Sep", hires: 13, exits: 2 },
  { month: "Oct", hires: 15, exits: 1 },
  { month: "Nov", hires: 12, exits: 0 },
  { month: "Dec", hires: 8, exits: 1 },
];

export const satisfactionTrend = [
  { quarter: "Q1 '24", score: 3.9 },
  { quarter: "Q2 '24", score: 4.0 },
  { quarter: "Q3 '24", score: 4.1 },
  { quarter: "Q4 '24", score: 4.2 },
  { quarter: "Q1 '25", score: 4.3 },
  { quarter: "Q2 '25", score: 4.3 },
];

export const departmentTurnover = [
  { name: "Sales", value: 14.2 },
  { name: "Support", value: 11.5 },
  { name: "Engineering", value: 6.1 },
  { name: "Marketing", value: 8.8 },
  { name: "Design", value: 5.2 },
  { name: "Operations", value: 7.4 },
];

export const retentionData = [
  { month: "M1", retention: 100 },
  { month: "M3", retention: 96 },
  { month: "M6", retention: 92 },
  { month: "M12", retention: 87 },
  { month: "M18", retention: 81 },
  { month: "M24", retention: 76 },
];

export const employees = [
  { id: "E-1042", name: "Ana Martins", role: "Product Designer", dept: "Design", country: "Portugal", office: "Lisbon", status: "Active", joined: "2023-04-12" },
  { id: "E-1043", name: "Lucas Pereira", role: "Backend Engineer", dept: "Engineering", country: "Brazil", office: "São Paulo", status: "Active", joined: "2022-11-03" },
  { id: "E-1044", name: "Sofia Almeida", role: "HR Partner", dept: "People", country: "Portugal", office: "Porto", status: "Onboarding", joined: "2025-05-02" },
  { id: "E-1045", name: "Liam Carter", role: "Account Executive", dept: "Sales", country: "USA", office: "New York", status: "Active", joined: "2024-01-19" },
  { id: "E-1046", name: "Yuki Tanaka", role: "Data Analyst", dept: "Analytics", country: "Japan", office: "Tokyo", status: "Active", joined: "2024-09-23" },
  { id: "E-1047", name: "Mateo Rivera", role: "Support Lead", dept: "Support", country: "Spain", office: "Madrid", status: "Active", joined: "2021-06-10" },
  { id: "E-1048", name: "Priya Shah", role: "Marketing Manager", dept: "Marketing", country: "UK", office: "London", status: "Active", joined: "2023-08-14" },
  { id: "E-1049", name: "Noah Becker", role: "DevOps Engineer", dept: "Engineering", country: "Germany", office: "Berlin", status: "Onboarding", joined: "2025-05-15" },
];

export const departments = [
  { name: "Engineering", lead: "Lucas Pereira", headcount: 48 },
  { name: "Sales", lead: "Liam Carter", headcount: 32 },
  { name: "Design", lead: "Ana Martins", headcount: 12 },
  { name: "Marketing", lead: "Priya Shah", headcount: 14 },
  { name: "Support", lead: "Mateo Rivera", headcount: 22 },
  { name: "People", lead: "Sofia Almeida", headcount: 8 },
];

export const onboardingTasks = [
  { id: 1, title: "Sign offer letter", done: true },
  { id: 2, title: "Upload ID & tax documents", done: true },
  { id: 3, title: "Complete personal profile", done: true },
  { id: 4, title: "Watch company intro video", done: false },
  { id: 5, title: "Meet your buddy", done: false },
  { id: 6, title: "Setup workstation & tools", done: false },
  { id: 7, title: "First week check-in survey", done: false },
];

export const surveys = [
  { id: "S-01", name: "Q2 Engagement Pulse", type: "Pulse", responses: 184, total: 210, status: "Live" },
  { id: "S-02", name: "New Hire 30-day", type: "Onboarding", responses: 12, total: 17, status: "Live" },
  { id: "S-03", name: "Annual Climate Survey", type: "Quarterly", responses: 198, total: 210, status: "Closed" },
  { id: "S-04", name: "Manager Feedback", type: "Anonymous", responses: 64, total: 120, status: "Live" },
];

export const heatmap = [
  { dept: "Engineering", scores: [4.4, 4.2, 4.5, 4.1, 4.3] },
  { dept: "Sales", scores: [3.6, 3.8, 3.9, 3.5, 3.7] },
  { dept: "Design", scores: [4.6, 4.5, 4.7, 4.4, 4.6] },
  { dept: "Support", scores: [3.9, 4.0, 3.8, 4.1, 4.0] },
  { dept: "Marketing", scores: [4.2, 4.3, 4.0, 4.1, 4.2] },
  { dept: "People", scores: [4.7, 4.6, 4.8, 4.5, 4.7] },
];
export const heatmapDims = ["Engagement", "Wellbeing", "Growth", "Mgmt", "Culture"];
