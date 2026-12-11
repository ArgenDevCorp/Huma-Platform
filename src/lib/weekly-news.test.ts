import { describe, expect, it } from "vitest";
import { dayLabel, weekLabel, weekOf, weeklyNews } from "@/lib/weekly-news";
import { greetingName, suggestNickname } from "@/lib/current-user";
import type { PayrollPerson } from "@/lib/people/model";

const TODAY = "2026-11-12"; // Thursday
const person = (over: Partial<PayrollPerson>): PayrollPerson => ({
  id: "X",
  name: "Persona",
  role: "Analista",
  dept: "Ventas",
  country: "Argentina",
  office: "—",
  status: "Activo",
  fileNumber: "LG-0001",
  stage: "active",
  departmentId: "d-ventas",
  locationId: null,
  managerId: null,
  joined: "2024-03-01",
  birthday: "1990-01-01",
  modality: "Híbrido",
  lead: "—",
  email: "",
  personalEmail: "",
  exitDate: "",
  reason: "",
  exitType: "—",
  rehireable: null,
  lifecycle: "Activo",
  hireCancelled: false,
  ...over,
});

describe("week", () => {
  it("runs Monday to Sunday", () => {
    expect(weekOf(TODAY)).toEqual({ start: "2026-11-09", end: "2026-11-15" });
    expect(weekLabel(TODAY)).toBe("Semana del 9 al 15 de noviembre");
    expect(weekLabel("2026-12-02")).toBe("Semana del 30 de noviembre al 6 de diciembre");
  });
  it("labels days like a person would", () => {
    expect(dayLabel("2026-11-12", TODAY)).toBe("Hoy");
    expect(dayLabel("2026-11-13", TODAY)).toBe("Mañana");
    expect(dayLabel("2026-11-11", TODAY)).toBe("Ayer");
    expect(dayLabel("2026-11-15", TODAY)).toBe("Domingo 15");
  });
});

describe("weeklyNews", () => {
  const people = [
    person({ id: "A", name: "Ana Cumple", birthday: "1992-11-14" }),
    person({ id: "B", name: "Beto Arranca", joined: "2026-11-13", lifecycle: "Próximo ingreso" }),
    person({ id: "C", name: "Caro Sale", exitDate: "2026-11-13", lifecycle: "En proceso de baja" }),
    person({ id: "D", name: "Dani Viene", joined: "2026-11-24", lifecycle: "Próximo ingreso" }),
    person({ id: "E", name: "Eli Aniversario", joined: "2022-11-09" }),
    person({ id: "F", name: "Fede Otra Semana", birthday: "1990-11-20" }),
    person({ id: "G", name: "Gabi Ya Entró", joined: "2026-11-10" }),
    person({ id: "H", name: "Hugo Primer Mes", joined: "2026-10-11" }),
    person({ id: "I", name: "Iri Se Fue Ayer", exitDate: "2026-11-11", lifecycle: "Baja" }),
    person({ id: "J", name: "Juan Muy Lejos", joined: "2027-01-20", lifecycle: "Próximo ingreso" }),
  ];
  const news = weeklyNews(
    people,
    [{ date: "2026-11-13", title: "After office", team: "Toda la empresa" }],
    new Set(["B", "D", "J"]),
    TODAY,
  );
  const of = (c: string) => news.filter((n) => n.category === c).map((n) => n.title);

  it("shows people about to start in the coming weeks", () => {
    expect(of("hires")).toEqual(["Beto Arranca", "Dani Viene"]);
  });
  it("shows only exits planned from today to Sunday", () => {
    expect(of("exits")).toEqual(["Caro Sale"]);
  });
  it("splits birthdays and yearly anniversaries (no first month)", () => {
    expect(of("birthdays")).toEqual(["Ana Cumple"]);
    expect(of("anniversaries")).toEqual(["Eli Aniversario"]);
    expect(news.some((n) => n.title === "Hugo Primer Mes")).toBe(false);
  });
  it("lists company events", () => {
    expect(of("events")).toEqual(["After office"]);
  });
  it("links each item to where you can act", () => {
    const find = (t: string) => news.find((n) => n.title === t)!.link;
    expect(find("Ana Cumple")).toEqual({
      to: "/dashboard/calendar",
      search: { date: "2026-11-14" },
    });
    expect(find("Beto Arranca")).toEqual({
      to: "/dashboard/onboarding",
      search: { person: "B" },
    });
    expect(find("Caro Sale")).toEqual({
      to: "/dashboard/offboarding",
      search: { person: "C" },
    });
  });
  it("says how many years someone completes", () => {
    expect(news.find((n) => n.title === "Eli Aniversario")!.detail).toMatch(
      /Cumple 4 años en la empresa/,
    );
  });
});

describe("greeting", () => {
  it("uses a common nickname, or the first name", () => {
    expect(suggestNickname("Sofía")).toBe("Sofi");
    expect(suggestNickname("Ignacio Martín")).toBe("Nacho");
    expect(suggestNickname("Ximena")).toBe("Ximena");
  });
  it("prefers the nickname the person chose", () => {
    expect(
      greetingName({ firstName: "Sofía", lastName: "Almeida", role: "", nickname: "Sofu" }),
    ).toBe("Sofu");
  });
});
