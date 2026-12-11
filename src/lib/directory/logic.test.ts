import { describe, expect, it } from "vitest";
import {
  absencesInRange,
  absencesOutsideWindow,
  birthdayLabel,
  calendarAgenda,
  canShowOrgChart,
  directoryDepartments,
  directoryOrgChart,
  filterDirectory,
  isValidWhatsapp,
  monthBounds,
  outOn,
  portalChartCollapsed,
  parseDirectoryFields,
  portalViewerListed,
  PROFILE_TOGGLES,
  profileFieldMissing,
  shiftMonth,
  toDirectoryProfile,
  toDirectorySettings,
  toPortalCalendar,
  toPortalDirectory,
  whatsappHref,
} from "./logic";
import { buildForest } from "@/lib/org-chart/tree";

const person = (over: Record<string, unknown>) => ({
  id: "p1",
  firstName: "Ana",
  lastName: "Pérez",
  position: "Diseñadora",
  department: "Producto",
  workEmail: "ana@example.com",
  ...over,
});

describe("parsing", () => {
  it("keeps only known fields, in canonical order, with the default as fallback", () => {
    expect(parseDirectoryFields(["whatsapp", "position", "salary", "position"])).toEqual([
      "position",
      "whatsapp",
    ]);
    expect(parseDirectoryFields(undefined)).toEqual([
      "position",
      "leader",
      "department",
      "office",
      "work_email",
    ]);
  });
  it("parses people and drops bad values", () => {
    const d = toPortalDirectory({
      fields: ["position"],
      people: [
        person({ birthday: "1990-07-15", modality: "space", languages: ["es", 3, ""] }),
        person({ id: "", firstName: "no id" }),
        person({ id: "p2", birthday: "07-15", languages: [] }),
      ],
    });
    expect(d.people).toHaveLength(2);
    expect(d.people[0]).toMatchObject({ birthday: null, modality: null, languages: ["es"] });
    expect(d.people[1]).toMatchObject({ birthday: "07-15", languages: null });
    expect(toPortalDirectory(null)).toEqual({ fields: expect.any(Array), people: [] });
  });
  it("parses the profile, settings and calendar", () => {
    expect(
      toDirectoryProfile({ showBirthday: true, whatsapp: "", entry: person({}) }),
    ).toMatchObject({
      showBirthday: true,
      showWhatsapp: false,
      whatsapp: null,
      entry: { id: "p1" },
    });
    expect(toDirectorySettings({ visibleFields: [], showAbsences: false })).toEqual({
      visibleFields: [],
      showAbsences: false,
    });
    const cal = toPortalCalendar({
      from: "2026-07-01",
      to: "2026-07-31",
      holidays: [{ date: "2026-07-09", kind: "holiday", nameEs: "Independencia" }, { date: "bad" }],
      birthdays: [{ employeeId: "p1", firstName: "Ana", lastName: "P", date: "2026-07-15" }],
      absences: [
        {
          employeeId: "p2",
          firstName: "Beto",
          lastName: "Q",
          startOn: "2026-07-13",
          endOn: "2026-07-17",
          typeId: "x",
        },
      ],
    });
    expect(cal.holidays).toHaveLength(1);
    expect(cal.absences[0]).toEqual({
      employeeId: "p2",
      firstName: "Beto",
      lastName: "Q",
      startOn: "2026-07-13",
      endOn: "2026-07-17",
    });
  });
});

describe("search and areas", () => {
  const people = toPortalDirectory({
    people: [
      person({}),
      person({
        id: "p2",
        firstName: "José",
        lastName: "Gómez",
        position: "Dev",
        department: "Ingeniería",
      }),
      person({ id: "p3", firstName: "Lu", lastName: "Sosa", position: null, department: null }),
    ],
  }).people;
  it("matches name, position and area without accents", () => {
    expect(filterDirectory(people, "jose").map((p) => p.id)).toEqual(["p2"]);
    expect(filterDirectory(people, "ingenieria").map((p) => p.id)).toEqual(["p2"]);
    expect(filterDirectory(people, "ana disen").map((p) => p.id)).toEqual(["p1"]);
    expect(filterDirectory(people, "").length).toBe(3);
    expect(filterDirectory(people, "", "Producto").map((p) => p.id)).toEqual(["p1"]);
  });
  it("lists distinct areas", () => {
    expect(directoryDepartments(people)).toEqual(["Ingeniería", "Producto"]);
  });
});

describe("org chart view", () => {
  it("needs the leader field", () => {
    expect(canShowOrgChart(["position"])).toBe(false);
    expect(canShowOrgChart(["leader"])).toBe(true);
  });
  it("keeps leaders only when they are listed", () => {
    const people = toPortalDirectory({
      people: [person({ managerId: "p9" }), person({ id: "p2", managerId: "p1", office: "CABA" })],
    }).people;
    expect(directoryOrgChart(people)).toEqual([
      expect.objectContaining({ id: "p1", managerId: null, fullName: "Ana Pérez" }),
      expect.objectContaining({ id: "p2", managerId: "p1", location: "CABA" }),
    ]);
  });
  it("opens the chart down to the viewer and their reports", () => {
    const people = toPortalDirectory({
      people: [
        person({ id: "ceo" }),
        person({ id: "lead", managerId: "ceo" }),
        person({ id: "me", managerId: "lead" }),
        person({ id: "mine", managerId: "me" }),
        person({ id: "mine2", managerId: "mine" }),
        person({ id: "other", managerId: "ceo" }),
        person({ id: "otherTeam", managerId: "other" }),
      ],
    }).people;
    const forest = buildForest(directoryOrgChart(people));
    expect([...portalChartCollapsed(forest, null)].sort()).toEqual(["lead", "me", "mine", "other"]);
    expect([...portalChartCollapsed(forest, "nobody")].sort()).toEqual([
      "lead",
      "me",
      "mine",
      "other",
    ]);
    expect([...portalChartCollapsed(forest, "me")].sort()).toEqual(["mine", "other"]);
  });
});

describe("contact", () => {
  it("builds wa.me links from digits", () => {
    expect(whatsappHref("+54 9 11 5555-0000")).toBe("https://wa.me/5491155550000");
    expect(whatsappHref(null)).toBeNull();
    expect(whatsappHref("12")).toBeNull();
  });
  it("validates like the database", () => {
    expect(isValidWhatsapp("+54 9 (11) 5555-0000")).toBe(true);
    expect(isValidWhatsapp("llamame")).toBe(false);
    expect(isValidWhatsapp("+1")).toBe(false);
  });
});

describe("dates", () => {
  it("formats birthdays without a year", () => {
    expect(birthdayLabel("07-15", "es")).toBe("15 de julio");
    expect(birthdayLabel("02-29", "en")).toBe("February 29");
    expect(birthdayLabel("1990-07-15", "es")).toBe("");
  });
  it("computes month bounds and moves months", () => {
    expect(monthBounds("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthBounds("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthBounds("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });
  it("builds the agenda and the absences of the range", () => {
    const cal = toPortalCalendar({
      from: "2026-07-01",
      to: "2026-07-31",
      holidays: [{ date: "2026-07-09", kind: "holiday", nameEs: "Independencia" }],
      birthdays: [
        { employeeId: "p1", firstName: "Ana", lastName: "P", date: "2026-07-09" },
        { employeeId: "p2", firstName: "Bea", lastName: "Q", date: "2026-07-02" },
      ],
      absences: [
        {
          employeeId: "p3",
          firstName: "Zoe",
          lastName: "R",
          startOn: "2026-07-13",
          endOn: "2026-07-17",
        },
        {
          employeeId: "p4",
          firstName: "Al",
          lastName: "S",
          startOn: "2026-06-29",
          endOn: "2026-07-01",
        },
        {
          employeeId: "p5",
          firstName: "Out",
          lastName: "T",
          startOn: "2026-08-01",
          endOn: "2026-08-02",
        },
      ],
    });
    expect(calendarAgenda(cal).map((d) => [d.date, d.holidays.length, d.birthdays.length])).toEqual(
      [
        ["2026-07-02", 0, 1],
        ["2026-07-09", 1, 1],
      ],
    );
    expect(absencesInRange(cal).map((a) => a.employeeId)).toEqual(["p4", "p3"]);
    expect(outOn(cal, "2026-07-15").map((a) => a.employeeId)).toEqual(["p3"]);
  });
});

describe("absence window of the calendar", () => {
  const cal = (from: string, to: string, extra: Record<string, unknown> = {}) =>
    toPortalCalendar({
      from,
      to,
      absencesFrom: "2026-11-01",
      absencesTo: "2027-12-31",
      ...extra,
    });

  it("parses the window and ignores malformed dates", () => {
    expect(cal("2026-12-01", "2026-12-31").absencesFrom).toBe("2026-11-01");
    expect(cal("2026-12-01", "2026-12-31", { absencesTo: "soon" }).absencesTo).toBeNull();
  });

  it("explains the months outside the window instead of saying nobody is out", () => {
    expect(absencesOutsideWindow(cal("2026-11-01", "2026-11-30"))).toBe(false);
    expect(absencesOutsideWindow(cal("2027-12-01", "2027-12-31"))).toBe(false);
    expect(absencesOutsideWindow(cal("2026-10-01", "2026-10-31"))).toBe(true);
    expect(absencesOutsideWindow(cal("2028-01-01", "2028-01-31"))).toBe(true);
  });

  it("an older server without a window never hides the list", () => {
    expect(absencesOutsideWindow(toPortalCalendar({ from: "2020-01-01", to: "2020-01-31" }))).toBe(
      false,
    );
  });
});

describe("portal viewer listed (directory, calendar and news)", () => {
  const today = "2026-12-11";
  it("hides them from upcoming hires and from onboarding before the hire date", () => {
    expect(portalViewerListed({ stage: "upcoming_hire", hireDate: "2026-12-01" }, today)).toBe(
      false,
    );
    expect(portalViewerListed({ stage: "onboarding", hireDate: "2026-12-12" }, today)).toBe(false);
  });

  it("shows them from the hire date and to active or offboarding people", () => {
    expect(portalViewerListed({ stage: "onboarding", hireDate: today }, today)).toBe(true);
    expect(portalViewerListed({ stage: "active", hireDate: "2030-01-01" }, today)).toBe(true);
    expect(portalViewerListed({ stage: "offboarding", hireDate: "2020-01-01" }, today)).toBe(true);
  });

  it("does not hide the links while the profile loads", () => {
    expect(portalViewerListed(undefined, today)).toBe(true);
  });
});

describe("profile: turned on but missing", () => {
  const toggle = (key: string) => PROFILE_TOGGLES.find((x) => x.key === key)!;
  const profile = (over: Record<string, unknown>, entry: Record<string, unknown> = {}) =>
    toDirectoryProfile({
      fields: ["birthday", "nationality", "languages", "whatsapp"],
      showBirthday: true,
      showNationality: true,
      showLanguages: true,
      showWhatsapp: true,
      whatsapp: null,
      entry: person({ id: "me", ...entry }),
      ...over,
    });

  it("flags the fields the person turned on that have no value", () => {
    const p = profile({});
    expect(profileFieldMissing(p, toggle("showBirthday"))).toBe(true);
    expect(profileFieldMissing(p, toggle("showNationality"))).toBe(true);
    expect(profileFieldMissing(p, toggle("showLanguages"))).toBe(true);
    expect(profileFieldMissing(p, toggle("showWhatsapp"))).toBe(true);
  });

  it("does not flag fields with a value, turned off, or hidden by the company", () => {
    const p = profile(
      { whatsapp: "+54 9 11 5555 0000", showLanguages: false, fields: ["birthday", "whatsapp"] },
      { birthday: "07-15", nationality: "Uruguaya" },
    );
    expect(profileFieldMissing(p, toggle("showBirthday"))).toBe(false);
    expect(profileFieldMissing(p, toggle("showWhatsapp"))).toBe(false);
    expect(profileFieldMissing(p, toggle("showLanguages"))).toBe(false);
    expect(profileFieldMissing(p, toggle("showNationality"))).toBe(false);
  });
});
