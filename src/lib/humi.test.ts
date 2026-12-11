import { describe, expect, it } from "vitest";
import {
  GUIDE,
  humiGreeting,
  SUPPORT_EMAIL,
  mailtoHref,
  humiReply,
  otherReply,
  sectionReply,
  taskReply,
} from "@/lib/humi";
import { translate } from "@/lib/i18n";

const ctx = { active: 286, upcoming: 4, leaving: 2, exits: 39 };
const intent = (q: string) => humiReply(q, ctx).intent;

describe("Humi menu", () => {
  it("starts by offering every section plus Otro", () => {
    const labels = humiGreeting().choices!.map((c) => c.label);
    expect(labels).toEqual([...GUIDE.map((s) => translate(s.labelKey)), "Otro"]);
  });

  it("lists a section's tasks with a link to it", () => {
    const r = sectionReply("documents");
    expect(r.choices!.some((c) => c.label === "Enviar un documento a firmar")).toBe(true);
    expect(r.links).toEqual([{ label: "Ir a Documentos", to: "/dashboard/documents" }]);
  });

  it("sends Ajustes to Ajustes and the personal preferences to Mi cuenta (PL-08)", () => {
    expect(sectionReply("settings").links).toEqual([
      { label: "Ir a Ajustes", to: "/dashboard/settings" },
    ]);
    for (const [task, hash] of [
      ["theme", "appearance"],
      ["language", "language"],
      ["menu", "menu"],
    ]) {
      expect(taskReply("settings", task).links).toEqual([
        { label: "Ir a Mi cuenta", to: "/dashboard/account", hash },
      ]);
    }
    expect(taskReply("settings", "brand").links).toEqual([
      { label: "Ir a Ajustes", to: "/dashboard/settings" },
    ]);
  });

  it("gives numbered steps for a task", () => {
    expect(taskReply("payroll", "offboard").steps!.length).toBeGreaterThan(2);
  });

  it("every task has steps and a route", () => {
    for (const s of GUIDE) {
      expect(s.to).toMatch(/^\/dashboard/);
      for (const t of s.tasks) expect(t.stepKeys.length).toBeGreaterThan(0);
    }
  });

  it("Otro asks the person to write their question", () => {
    expect(otherReply().text).toMatch(/Contame con qué puedo ayudarte/);
  });
});

describe("humiReply (free text)", () => {
  it("finds the step-by-step for common questions, without accents or capitals", () => {
    expect(intent("¿Cómo doy de alta a alguien?")).toMatch(/\/hire$/);
    expect(intent("como lanzo una ENCUESTA de clima")).toBe("surveys/launch");
    expect(intent("quiero cambiar el idioma a ingles")).toBe("settings/language");
    expect(intent("necesito enviar a firmar un contrato")).toBe("documents/send");
    expect(intent("como mando el link de preboarding")).toBe("onboarding/preboarding");
    expect(intent("quiero crear una carpeta en el legajo")).toBe("records/folder");
  });

  it("prefers the more specific phrase", () => {
    expect(intent("¿Cómo puedo cancelar baja de alguien?")).toMatch(/cancel/);
    expect(intent("quiero dar de baja a una persona")).toMatch(/offboard|start/);
  });

  it("shows a section's options when only the section is named", () => {
    expect(intent("encuestas")).toBe("section:surveys");
  });

  it("answers headcount with live numbers", () => {
    const r = humiReply("¿Cuántas personas hay en nómina?", ctx);
    expect(r.intent).toBe("headcount");
    expect(r.text).toContain("286");
  });

  it("sends anything it doesn't know to support", () => {
    const r = humiReply("¿cuál es la capital de Mongolia?", ctx);
    expect(r.intent).toBe("fallback");
    expect(r.support).toBe(true);
    expect(r.text).toContain(SUPPORT_EMAIL);
  });
});

describe("mailtoHref", () => {
  it("builds a mailto link with encoded subject and body", () => {
    expect(mailtoHref("a@b.com")).toBe("mailto:a@b.com");
    expect(mailtoHref("a@b.com", "Plan Empresas", "Hola & 250 + más")).toBe(
      "mailto:a@b.com?subject=Plan%20Empresas&body=Hola%20%26%20250%20%2B%20m%C3%A1s",
    );
  });
});

describe("people guides (B22)", () => {
  it("payroll and records guides lead to /dashboard/people", () => {
    for (const id of ["payroll", "records"]) {
      expect(GUIDE.find((g) => g.id === id)?.to).toBe("/dashboard/people");
    }
  });
});
