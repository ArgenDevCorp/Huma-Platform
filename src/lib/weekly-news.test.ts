import { describe, expect, it } from "vitest";
import { dayLabel, weekLabel, weekOf, weeklyNews } from "@/lib/weekly-news";
import { greetingName, suggestNickname } from "@/lib/current-user";
import type { PayrollPerson } from "@/lib/payroll-model";

const TODAY = "2026-11-12"; // jueves
const person = (over: Partial<PayrollPerson>): PayrollPerson => ({
  id: "X", name: "Persona", role: "Analista", dept: "Ventas", country: "Argentina", office: "—", status: "Activo",
  joined: "2024-03-01", birthday: "1990-01-01", modality: "Híbrido", lead: "—", email: "", personalEmail: "",
  exitDate: "", reason: "", exitType: "—", rehireable: null, lifecycle: "Activo", ...over,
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
    person({ id: "B", name: "Beto Nuevo", joined: "2026-11-10" }),
    person({ id: "C", name: "Caro Sale", exitDate: "2026-11-13", lifecycle: "En proceso de baja" }),
    person({ id: "D", name: "Dani Viene", joined: "2026-11-24", lifecycle: "Próximo ingreso" }),
    person({ id: "E", name: "Eli Aniversario", joined: "2022-11-09" }),
    person({ id: "F", name: "Fede Otra Semana", birthday: "1990-11-20" }),
  ];
  const news = weeklyNews(people, [{ date: "2026-11-13", title: "After office", team: "Toda la empresa" }], new Set(["B", "D"]), TODAY);
  const of = (c: string) => news.filter((n) => n.category === c).map((n) => n.title);

  it("groups this week's news by category", () => {
    expect(of("celebraciones")).toEqual(expect.arrayContaining(["Ana Cumple", "Eli Aniversario"]));
    expect(of("celebraciones")).not.toContain("Fede Otra Semana");
    expect(of("eventos")).toEqual(["After office"]);
    expect(of("ingresos")).toEqual(["Beto Nuevo"]);
    expect(of("bajas")).toEqual(["Caro Sale"]);
    expect(of("onboarding")).toEqual(["Dani Viene"]);
  });

  it("links each item to where you can act", () => {
    const find = (t: string) => news.find((n) => n.title === t)!.link;
    expect(find("Ana Cumple")).toEqual({ to: "/dashboard/calendar", search: { date: "2026-11-14" } });
    expect(find("Beto Nuevo")).toEqual({ to: "/dashboard/onboarding", search: { person: "Beto Nuevo" } });
    expect(find("Caro Sale")).toEqual({ to: "/dashboard/offboarding", search: { person: "Caro Sale" } });
  });

  it("says how many years someone completes", () => {
    expect(news.find((n) => n.title === "Eli Aniversario")!.detail).toMatch(/Cumple 4 años en la empresa/);
  });
});

describe("greeting", () => {
  it("uses a common nickname, or the first name", () => {
    expect(suggestNickname("Sofía")).toBe("Sofi");
    expect(suggestNickname("Ignacio Martín")).toBe("Nacho");
    expect(suggestNickname("Ximena")).toBe("Ximena");
  });
  it("prefers the nickname the person chose", () => {
    expect(greetingName({ firstName: "Sofía", lastName: "Almeida", role: "", nickname: "Sofu" })).toBe("Sofu");
  });
});
