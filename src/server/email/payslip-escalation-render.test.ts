import { describe, expect, it } from "vitest";
import { renderContextSchema } from "./context";
import {
  isPayslipEscalationContext,
  mergePayslipEscalationVars,
} from "./payslip-escalation-render";
import { RenderError, renderEmail } from "./render";

const base = {
  kind: "payslip_escalation",
  templateKey: "payslip_escalation",
  params: { batchId: "b", managerEmployeeId: "m" },
  org: { displayName: "Acme", locale: "es", timezone: "America/Argentina/Buenos_Aires" },
  recipient: { firstName: "Marta", locale: "es" },
};

function render(extra: unknown) {
  const ctx = renderContextSchema.parse(mergePayslipEscalationVars(base, extra));
  return renderEmail(ctx, { appUrl: "http://app.localhost" });
}

describe("payslip escalation render (B15 T3)", () => {
  it("detects the kind", () => {
    expect(isPayslipEscalationContext(base)).toBe(true);
    expect(isPayslipEscalationContext({ kind: "automation" })).toBe(false);
  });

  it("lists names escaped, with a one-line subject", () => {
    const out = render({
      documentName: "Recibo Nov",
      label: "Nov\n2026",
      names: ["Eva <b>Uno</b>", "Leo Dos"],
      more: 2,
    });
    expect(out.subject).not.toMatch(/[\r\n]/);
    expect(out.subject).toContain("Nov 2026");
    expect(out.html).toContain("Eva &lt;b&gt;Uno&lt;/b&gt;");
    expect(out.html).not.toContain("<b>Uno</b>");
    expect(out.text).toContain("Leo Dos");
    expect(out.text).toContain("2 más");
  });

  it("nothing pending throws nothing_pending", () => {
    expect(() => render(null)).toThrow(RenderError);
    try {
      render({ names: [] });
    } catch (err) {
      expect((err as RenderError).code).toBe("nothing_pending");
    }
  });

  it("payslip requests use their own texts", () => {
    const ctx = renderContextSchema.parse({
      kind: "signature_request",
      params: { payslip: true, documentName: "Recibo Nov" },
      org: { displayName: "Acme", locale: "es" },
    });
    const out = renderEmail(ctx, {
      appUrl: "http://app.localhost",
      linkUrl: "http://app.localhost/sign/x",
    });
    expect(out.subject).toContain("recibo de sueldo");
    const doc = renderEmail(
      renderContextSchema.parse({ ...ctx, params: { documentName: "Contrato" } }),
      { appUrl: "http://app.localhost", linkUrl: "http://app.localhost/sign/x" },
    );
    expect(doc.subject).not.toContain("recibo");
  });
});
