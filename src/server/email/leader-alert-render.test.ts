import { describe, expect, it } from "vitest";
import { renderContextSchema } from "./context";
import {
  isLeaderAlertContext,
  leaderAlertParts,
  mergeLeaderAlertVars,
} from "./leader-alert-render";
import { renderEmail } from "./render";

const APP = "https://huma-staging.sekai.com.ar";
const raw = (over: Record<string, unknown> = {}) => ({
  kind: "automation",
  templateKey: "leader_first_month",
  org: { displayName: "Acme", locale: "es", timezone: "America/Argentina/Buenos_Aires" },
  recipient: { firstName: "Mara" },
  variables: { nombre: "Mara", empresa: "Acme" },
  template: null,
  ...over,
});

describe("leader alert detection and merge", () => {
  it("detects leader alerts only by kind and key", () => {
    expect(isLeaderAlertContext(raw())).toBe(true);
    expect(isLeaderAlertContext(raw({ templateKey: "birthday" }))).toBe(false);
    expect(isLeaderAlertContext(raw({ templateKey: "leader_unknown" }))).toBe(false);
    expect(isLeaderAlertContext(raw({ kind: "template" }))).toBe(false);
    expect(isLeaderAlertContext(null)).toBe(false);
  });
  it("merges only string variables with safe names", () => {
    const merged = mergeLeaderAlertVars(raw(), {
      variables: { colaborador: "Ana", "bad-key": "x", anios: null, hito_fecha: "2027-03-15" },
    });
    expect(merged.variables).toEqual({
      nombre: "Mara",
      empresa: "Acme",
      colaborador: "Ana",
      hito_fecha: "2027-03-15",
    });
    expect(mergeLeaderAlertVars(raw(), null).variables).toEqual({
      nombre: "Mara",
      empresa: "Acme",
    });
  });
});

describe("leader alert rendering", () => {
  it("uses the suggested message when there is no company template", () => {
    const ctx = renderContextSchema.parse(
      mergeLeaderAlertVars(raw(), {
        variables: {
          colaborador: "Ana <b>",
          apellido_colaborador: "Uno",
          hito_fecha: "2027-03-15",
        },
      }),
    );
    const parts = leaderAlertParts(ctx, "es");
    expect(parts?.template?.subject).toContain("{{colaborador}}");
    expect(parts?.variables.fecha_hito).toBe("15 de marzo");
    const out = renderEmail(ctx, { appUrl: APP });
    expect(out.subject).toBe("Ana <b> cumple su primer mes en Acme");
    expect(out.html).toContain("Ana &lt;b&gt; Uno");
    expect(out.html).not.toContain("<b>");
    expect(out.text).toContain("15 de marzo");
  });
  it("uses the English suggested message for English organizations", () => {
    const ctx = renderContextSchema.parse(
      raw({
        org: { displayName: "Acme", locale: "en" },
        templateKey: "leader_birthday",
        variables: { colaborador: "Ana", hito_fecha: "2027-02-28" },
      }),
    );
    const out = renderEmail(ctx, { appUrl: APP });
    expect(out.subject).toBe("Ana's birthday");
    expect(out.text).toContain("February 28");
  });
  it("prefers the company template when there is one", () => {
    const ctx = renderContextSchema.parse(
      raw({
        template: { subject: "Hito: {{hito}} de {{colaborador}}", body: "{{fecha_hito}}" },
        variables: { colaborador: "Ana", hito_fecha: "2027-03-15" },
      }),
    );
    expect(leaderAlertParts(ctx, "es")?.template).toBeNull();
    expect(renderEmail(ctx, { appUrl: APP }).subject).toBe("Hito: Primer mes de Ana");
  });
  it("leaves other automations alone", () => {
    const ctx = renderContextSchema.parse(raw({ templateKey: "birthday" }));
    expect(leaderAlertParts(ctx, "es")).toBeNull();
    expect(() => renderEmail(ctx, { appUrl: APP })).toThrow();
  });
});
