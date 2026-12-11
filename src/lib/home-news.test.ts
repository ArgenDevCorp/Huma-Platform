import { describe, expect, it } from "vitest";
import { allowedNewsCategories, homeNews, homeNewsView } from "@/lib/home-news";
import { yearlyDate } from "@/lib/people-events";
import { legacyEventsToImport } from "@/lib/calendar/legacy";
import type { CompanyEvent } from "@/lib/calendar/types";
import { APP_MODULES, type ModuleAccess, type RosterRow } from "@/lib/people/types";

const TZ = "America/Argentina/Buenos_Aires"; // UTC-3, no DST

const row = (over: Partial<RosterRow>): RosterRow => ({
  id: "00000000-0000-0000-0000-000000000001",
  fileNumber: 1,
  externalRef: null,
  firstName: "Ana",
  lastName: "Uno",
  fullName: "Ana Uno",
  workEmail: null,
  position: "Analista",
  departmentId: "d1",
  departmentName: "Ventas",
  locationId: null,
  country: null,
  city: null,
  managerId: null,
  managerName: null,
  modality: "hybrid",
  contractType: null,
  workSchedule: null,
  gender: null,
  genderOther: null,
  birthDate: null,
  hireDate: "2020-03-01",
  exitDate: null,
  stage: "active",
  personalEmail: null,
  exitType: null,
  exitReason: null,
  rehireEligible: null,
  exitStatus: null,
  hireCancelled: false,
  ...over,
});

const event = (over: Partial<CompanyEvent>): CompanyEvent => ({
  id: "e1",
  title: "All-hands",
  description: null,
  kind: "company",
  startsOn: "2026-12-10",
  endsOn: null,
  allDay: true,
  location: null,
  audience: null,
  visibility: "organization",
  ...over,
});

const accessWith = (over: Partial<ModuleAccess>): ModuleAccess => ({
  ...(Object.fromEntries(APP_MODULES.map((m) => [m, "none"])) as ModuleAccess),
  home: "view",
  ...over,
});
const OWNER = Object.fromEntries(APP_MODULES.map((m) => [m, "edit"])) as ModuleAccess;

describe("home news: organization timezone", () => {
  it("Sunday 23:30 in the org zone is still the old week although UTC is already Monday", () => {
    // 2026-12-14T02:30Z = Sunday 2026-12-13 23:30 in Buenos Aires.
    const news = homeNews({
      rows: [],
      events: [event({ startsOn: "2026-12-13" }), event({ id: "e2", startsOn: "2026-12-14" })],
      access: OWNER,
      timezone: TZ,
      now: new Date("2026-12-14T02:30:00Z"),
    });
    expect(news.today).toBe("2026-12-13");
    expect(news.items.map((i) => i.date)).toEqual(["2026-12-13"]);
  });

  it("in UTC the same instant is already the next week", () => {
    const news = homeNews({
      rows: [],
      events: [event({ startsOn: "2026-12-13" }), event({ id: "e2", startsOn: "2026-12-14" })],
      access: OWNER,
      timezone: "UTC",
      now: new Date("2026-12-14T02:30:00Z"),
    });
    expect(news.today).toBe("2026-12-14");
    expect(news.items.map((i) => i.date)).toEqual(["2026-12-14"]);
  });

  it("an invalid zone falls back to the default one", () => {
    const news = homeNews({
      rows: [],
      events: [],
      access: OWNER,
      timezone: "Not/AZone",
      now: new Date("2026-12-14T02:30:00Z"),
    });
    expect(news.today).toBe("2026-12-13");
  });
});

describe("home news: year boundary", () => {
  it("shows birthdays and anniversaries on both sides of New Year", () => {
    // Week of Monday 2026-12-28 .. Sunday 2027-01-03.
    const rows = [
      row({ id: "00000000-0000-0000-0000-000000000001", fullName: "Dic", birthDate: "1990-12-30" }),
      row({
        id: "00000000-0000-0000-0000-000000000002",
        fileNumber: 2,
        fullName: "Ene",
        birthDate: "1991-01-02",
        hireDate: "2022-01-03",
      }),
    ];
    const news = homeNews({
      rows,
      events: [event({ startsOn: "2027-01-01", title: "Año nuevo" })],
      access: OWNER,
      timezone: TZ,
      now: new Date("2026-12-31T15:00:00Z"),
    });
    expect(news.items.map((i) => `${i.category}:${i.date}`)).toEqual([
      "birthdays:2026-12-30",
      "events:2027-01-01",
      "birthdays:2027-01-02",
      "anniversaries:2027-01-03",
    ]);
    expect(news.items.find((i) => i.category === "anniversaries")?.detail).toContain("5");
  });
});

describe("home news: cancelled hires (PL-04)", () => {
  it("is neither a hire nor an exit of the week", () => {
    const rows = [
      row({
        id: "00000000-0000-0000-0000-000000000003",
        fullName: "Cancelada",
        stage: "exited",
        hireDate: "2026-12-31",
        exitDate: "2026-12-31",
        exitType: "hire_cancelled",
        exitReason: "Rechazó la oferta",
        exitStatus: "completed",
        hireCancelled: true,
      }),
      row({
        id: "00000000-0000-0000-0000-000000000004",
        fileNumber: 4,
        fullName: "Ingresa",
        stage: "upcoming_hire",
        hireDate: "2027-01-02",
      }),
    ];
    const news = homeNews({
      rows,
      events: [],
      access: OWNER,
      timezone: TZ,
      now: new Date("2026-12-29T15:00:00Z"),
    });
    expect(news.items.filter((i) => i.category === "hires" || i.category === "exits")).toHaveLength(
      1,
    );
    expect(
      news.items.some((i) => i.title.includes("Cancelada") || i.detail.includes("Cancelada")),
    ).toBe(false);
  });
});

describe("home news: Feb 29 birthdays", () => {
  it("falls on Feb 28 in non-leap years and on Feb 29 in leap years", () => {
    expect(yearlyDate("2000-02-29", 2027)).toBe("2027-02-28");
    expect(yearlyDate("2000-02-29", 2028)).toBe("2028-02-29");
    expect(yearlyDate("2000-02-29", 2100)).toBe("2100-02-28");
    expect(yearlyDate("1990-07-15", 2027)).toBe("2027-07-15");
  });

  it("appears in the week of Feb 28 of a non-leap year", () => {
    const news = homeNews({
      rows: [row({ fullName: "Bisiesto", birthDate: "2000-02-29" })],
      events: [],
      access: OWNER,
      timezone: TZ,
      now: new Date("2027-02-26T15:00:00Z"), // Friday; week 2027-02-22 .. 2027-02-28
    });
    expect(news.items.filter((i) => i.category === "birthdays").map((i) => i.date)).toEqual([
      "2027-02-28",
    ]);
  });
});

describe("home news: module access", () => {
  const rows = [
    row({ fullName: "Cumple", birthDate: "1990-12-10" }),
    row({
      id: "00000000-0000-0000-0000-000000000002",
      fileNumber: 2,
      fullName: "Nuevo",
      hireDate: "2026-12-11",
      stage: "onboarding",
    }),
    row({
      id: "00000000-0000-0000-0000-000000000003",
      fileNumber: 3,
      fullName: "Se va",
      stage: "offboarding",
      exitDate: "2026-12-12",
    }),
  ];
  const run = (access: ModuleAccess) =>
    homeNews({
      rows,
      events: [event({})],
      access,
      timezone: TZ,
      now: new Date("2026-12-09T15:00:00Z"),
    })
      .items.map((i) => i.category)
      .sort();

  it("an owner sees every category", () => {
    expect(run(OWNER)).toEqual(["birthdays", "events", "exits", "hires"]);
  });
  it("home view alone only shows company events", () => {
    expect(run(accessWith({}))).toEqual(["events"]);
  });
  it("calendar view adds birthdays and anniversaries", () => {
    expect(run(accessWith({ calendar: "view" }))).toEqual(["birthdays", "events"]);
  });
  it("onboarding view adds hires; offboarding view adds exits", () => {
    expect(run(accessWith({ onboarding: "view" }))).toEqual(["events", "hires"]);
    expect(run(accessWith({ offboarding: "edit" }))).toEqual(["events", "exits"]);
  });
  it("payroll view covers people categories", () => {
    expect([...allowedNewsCategories(accessWith({ payroll: "view" }))].sort()).toEqual([
      "anniversaries",
      "birthdays",
      "events",
      "exits",
      "hires",
      "holidays",
    ]);
  });
  it("holidays need home, calendar or absences view (B17)", () => {
    const noHome = { ...accessWith({ payroll: "view" }), home: "none" as const };
    expect(allowedNewsCategories(noHome).has("holidays")).toBe(false);
    expect(allowedNewsCategories({ ...noHome, absences: "view" }).has("holidays")).toBe(true);
    expect(allowedNewsCategories({ ...noHome, calendar: "view" }).has("holidays")).toBe(true);
  });
  it("lists the week's holidays with their locations, only when allowed", () => {
    const holidays = [
      {
        date: "2026-12-08",
        name: "Inmaculada Concepción",
        kind: "holiday" as const,
        places: null,
        provisional: false,
      },
      {
        date: "2026-12-10",
        name: "Día de la ciudad",
        kind: "nonWorking" as const,
        places: ["Córdoba"],
        provisional: true,
      },
      {
        date: "2026-12-20",
        name: "Otra semana",
        kind: "holiday" as const,
        places: null,
        provisional: false,
      },
    ];
    const run = (access: ModuleAccess) =>
      homeNews({
        rows: [],
        events: [],
        holidays,
        access,
        timezone: TZ,
        now: new Date("2026-12-09T15:00:00Z"),
      }).items.filter((i) => i.category === "holidays");
    const items = run(OWNER);
    expect(items.map((i) => i.date)).toEqual(["2026-12-08", "2026-12-10"]);
    expect(items[1].detail).toContain("Córdoba");
    expect(items[1].detail).toContain("provisorio");
    expect(run({ ...accessWith({}), home: "none" })).toEqual([]);
  });
  it("company event items carry the database id and the audience", () => {
    const news = homeNews({
      rows: [],
      events: [event({ id: "abc", audience: "Comercial" })],
      access: OWNER,
      timezone: TZ,
      now: new Date("2026-12-09T15:00:00Z"),
    });
    expect(news.items[0]).toMatchObject({ id: "event-abc", detail: "Comercial" });
  });
});

describe("legacy calendar import", () => {
  it("keeps valid events, maps old types and drops invalid ones", () => {
    const out = legacyEventsToImport([
      { id: "c-1", date: "2026-03-10", type: "company", title: "Kickoff", team: "Ventas" },
      { id: "c-2", date: "2026-03-11", endDate: "2026-03-12", type: "ingreso", title: "Ingreso" },
      { id: "c-3", date: "2026-02-30", type: "company", title: "Bad date" },
      { id: "c-4", date: "2026-03-10", type: "company", title: "   " },
      { id: "c-5", date: "2026-03-10", endDate: "2026-03-01", type: "company", title: "Reversed" },
      "garbage",
    ]);
    expect(out).toEqual([
      {
        title: "Kickoff",
        kind: "company",
        startsOn: "2026-03-10",
        endsOn: null,
        audience: "Ventas",
      },
      {
        title: "Ingreso",
        kind: "hire",
        startsOn: "2026-03-11",
        endsOn: "2026-03-12",
        audience: null,
      },
    ]);
  });
  it("ignores anything that is not an array", () => {
    expect(legacyEventsToImport({ a: 1 })).toEqual([]);
    expect(legacyEventsToImport(null)).toEqual([]);
  });
});

describe("homeNewsView (PL-13)", () => {
  it("is an error, not empty categories, when the first load fails", () => {
    expect(homeNewsView(undefined, true)).toEqual({ state: "error", items: null });
    expect(homeNewsView(undefined, false)).toEqual({ state: "loading", items: null });
  });
  it("keeps what was already shown when a background refetch fails", () => {
    expect(homeNewsView({ items: [] }, true)).toEqual({ state: "ready", items: [] });
  });
});
