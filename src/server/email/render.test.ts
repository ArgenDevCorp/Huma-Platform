import { describe, expect, it } from "vitest";
import enEmail from "@/locales/en/email";
import esEmail from "@/locales/es/email";
import { renderContextSchema } from "./context";
import { escapeHtml, fillTemplate, headerSafe, RenderError, renderEmail } from "./render";

const APP = "https://huma-staging.sekai.com.ar";
const ctx = (over: Record<string, unknown>) =>
  renderContextSchema.parse({
    kind: "template",
    org: {
      displayName: "Acme <b>SA</b>",
      locale: "es",
      timezone: "America/Argentina/Buenos_Aires",
    },
    recipient: { firstName: "Ana" },
    ...over,
  });

function keys(tree: object, prefix = ""): string[] {
  return Object.entries(tree).flatMap(([k, v]) =>
    typeof v === "string" ? [`${prefix}${k}`] : keys(v as object, `${prefix}${k}.`),
  );
}

describe("email locale", () => {
  it("has the same keys in es and en", () => {
    expect(keys(enEmail).sort()).toEqual(keys(esEmail).sort());
  });
});

describe("helpers", () => {
  it("escapes HTML and strips header breaks", () => {
    expect(escapeHtml(`<a href="x">'&`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;");
    expect(headerSafe("Hola\r\nBcc: x@y.z")).toBe("Hola Bcc: x@y.z");
  });
  it("fills known variables and blanks unknown ones", () => {
    expect(fillTemplate("Hola {{nombre}} {{ nope }}!", { nombre: "Ana" })).toBe("Hola Ana !");
  });
});

describe("renderEmail", () => {
  it("renders templates escaped, with empresa from the organization", () => {
    const out = renderEmail(
      ctx({
        template: {
          subject: "Hola {{nombre}}\r\nBcc: evil@x.io",
          body: "<script>x</script>\n{{empresa}}",
        },
        variables: { nombre: "Ana <i>", enlace_encuesta: "https://evil.io/p" },
      }),
      { appUrl: APP },
    );
    expect(out.subject).toBe("Hola Ana <i> Bcc: evil@x.io");
    expect(out.html).toContain("&lt;script&gt;x&lt;/script&gt;<br>Acme &lt;b&gt;SA&lt;/b&gt;");
    expect(out.html).not.toContain("<script>");
    expect(out.html).not.toContain("evil.io");
    expect(out.text).toContain("Acme <b>SA</b>");
  });

  it("keeps link variables that point to the app", () => {
    const out = renderEmail(
      ctx({
        template: { subject: "s", body: "{{enlace_encuesta}}" },
        variables: { enlace_encuesta: `${APP}/s/1` },
      }),
      { appUrl: APP },
    );
    expect(out.text).toContain(`${APP}/s/1`);
  });

  it("renders the invitation with its link and in English when asked", () => {
    const link = `${APP}/auth/accept-invite?token=abc`;
    const es = renderEmail(
      ctx({
        kind: "invitation",
        link: { purpose: "invitation", nonce: "n", expiresAt: "2026-12-12T12:00:00Z" },
      }),
      { appUrl: APP, linkUrl: link },
    );
    expect(es.subject).toBe("Acme <b>SA</b> te invita a HUMA");
    expect(es.html).toContain(`href="${escapeHtml(link)}"`);
    expect(es.html).toContain("Hola Ana:");
    expect(es.text).toContain("12 de diciembre de 2026");
    const en = renderEmail(
      ctx({ kind: "invitation", recipient: { firstName: null, locale: "en" } }),
      { appUrl: APP, linkUrl: link },
    );
    expect(en.subject).toBe("Acme <b>SA</b> invited you to HUMA");
    expect(en.text.startsWith("Hi,")).toBe(true);
  });

  it("refuses link mails without a link and unknown kinds", () => {
    expect(() => renderEmail(ctx({ kind: "preboarding_link" }), { appUrl: APP })).toThrow(
      RenderError,
    );
    expect(() => renderEmail(ctx({ kind: "weird" }), { appUrl: APP })).toThrow(
      "render_unknown_kind",
    );
    expect(() => renderEmail(ctx({ kind: "template" }), { appUrl: APP })).toThrow(
      "render_missing_template",
    );
  });

  it("renders lead notifications and the logo", () => {
    const out = renderEmail(
      ctx({
        kind: "lead_notification",
        org: null,
        lead: { form: "demo", first_name: "Juan", email: "j@x.io", extra: { day: "2026-12-10" } },
      }),
      { appUrl: APP, logoUrl: "https://cdn/x.png" },
    );
    expect(out.subject).toBe("Nuevo contacto desde la web de HUMA (demo)");
    expect(out.text).toContain("Nombre: Juan\nMail: j@x.io\nDía: 2026-12-10");
    expect(out.html).toContain('src="https://cdn/x.png"');
  });
});
