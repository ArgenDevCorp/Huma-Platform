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

  it("renders the portal invitation with its link (B14)", () => {
    const link = `${APP}/auth/accept-portal?token=abc`;
    const es = renderEmail(
      ctx({
        kind: "portal_invitation",
        link: { purpose: "portal_invite", nonce: "n", expiresAt: "2026-12-20T12:00:00Z" },
      }),
      { appUrl: APP, linkUrl: link },
    );
    expect(es.subject).toBe("Acme <b>SA</b> te da acceso a tu portal en HUMA");
    expect(es.html).toContain(`href="${escapeHtml(link)}"`);
    expect(() => renderEmail(ctx({ kind: "portal_invitation" }), { appUrl: APP })).toThrow(
      "render_missing_link",
    );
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

describe("buddy mails (B13)", () => {
  const params = {
    buddyId: "b1",
    newHire: {
      firstName: "Hugo",
      lastName: "<b>Nuevo</b>",
      position: "Dev",
      area: "Engineering",
      hireDate: "2026-03-09",
    },
    leader: "Marta Lider",
    tasks: [
      { title: "Café con el equipo\r\nBcc: x", due: "2026-03-11" },
      { title: "Sin fecha", due: null },
    ],
    kit: { title: "Kit", body: "Hola <script>" },
  };

  it("renders the assignment with escaped data, tasks, kit text and the kit link", () => {
    const out = renderEmail(ctx({ kind: "buddy_assigned", params }), {
      appUrl: APP,
      linkUrl: `${APP}/k/tok`,
    });
    expect(out.subject).toBe("Sos referente de Hugo <b>Nuevo</b> en Acme <b>SA</b>");
    expect(out.html).toContain("Hugo &lt;b&gt;Nuevo&lt;/b&gt;");
    expect(out.html).not.toContain("<script>");
    expect(out.text).toContain("Ingresa el 9 de marzo de 2026.");
    expect(out.text).toContain("Su líder es Marta Lider.");
    expect(out.text).toContain("- Café con el equipo Bcc: x (");
    expect(out.text).toContain("- Sin fecha");
    expect(out.text).toContain("Hola <script>");
    expect(out.html).toContain(`href="${APP}/k/tok"`);
  });

  it("refuses the assignment without the kit link", () => {
    expect(() => renderEmail(ctx({ kind: "buddy_assigned", params }), { appUrl: APP })).toThrow(
      RenderError,
    );
  });

  it("renders the reminder without a link", () => {
    const out = renderEmail(ctx({ kind: "buddy_reminder", params }), { appUrl: APP });
    expect(out.subject).toBe("Recordatorio: tareas de referente con Hugo <b>Nuevo</b>");
    expect(out.text).toContain("- Café con el equipo Bcc: x (");
    expect(out.html).not.toContain("href=");
  });
});

describe("onboarding task assigned", () => {
  const params = {
    employeeId: "h1",
    stepIds: [1, 2],
    newHire: { firstName: "Hugo", lastName: "<b>Nuevo</b>", hireDate: "2026-03-09" },
    tasks: [
      { title: "Preparar notebook", due: "2020-01-01" },
      { title: "Alta en Slack", due: "" },
    ],
  };

  it("lists the tasks and links to the portal", () => {
    const out = renderEmail(ctx({ kind: "onboarding_task_assigned", params }), { appUrl: APP });
    expect(out.subject).toBe("Tenés tareas del onboarding de Hugo <b>Nuevo</b>");
    expect(out.html).toContain("Hugo &lt;b&gt;Nuevo&lt;/b&gt;");
    expect(out.text).toContain("- Preparar notebook (vencida el");
    expect(out.text).toContain("- Alta en Slack");
    expect(out.html).toContain(`href="${APP}/portal/tasks"`);
  });

  it("is suppressed when no task is left", () => {
    expect(() =>
      renderEmail(ctx({ kind: "onboarding_task_assigned", params: { ...params, tasks: [] } }), {
        appUrl: APP,
      }),
    ).toThrow(RenderError);
  });
});

describe("rich template bodies", () => {
  it("renders sanitized HTML with escaped variables and a text part", () => {
    const out = renderEmail(
      ctx({
        variables: { nombre: "<b>Ana</b>" },
        template: {
          subject: "Hola {{nombre}}",
          body: '<h2 data-align="center">Bienvenida</h2><p onclick="x()">Hola <strong><span data-variable="nombre">{{nombre}}</span></strong><script>alert(1)</script></p><ul><li><p>uno</p></li></ul>',
        },
      }),
      { appUrl: APP },
    );
    expect(out.html).toContain(
      '<h2 style="margin:0 0 14px;font-size:20px;line-height:1.3;text-align:center">Bienvenida</h2>',
    );
    expect(out.html).toContain("Hola <strong>&lt;b&gt;Ana&lt;/b&gt;</strong>");
    expect(out.html).not.toContain("script");
    expect(out.html).not.toContain("onclick");
    expect(out.html).not.toContain("data-variable");
    expect(out.text).toContain("Bienvenida\n\nHola <b>Ana</b>\n\n- uno");
  });
  it("keeps legacy plain-text bodies as before", () => {
    const out = renderEmail(ctx({ template: { subject: "s", body: "Hola <b>\n\nChau" } }), {
      appUrl: APP,
    });
    expect(out.html).toContain('<p style="margin:0 0 16px">Hola &lt;b&gt;</p>');
  });
});

describe("absence request mails (B14 part B)", () => {
  const params = {
    requesterName: "Eva Uno",
    requestKind: "request",
    typeName: "Vacaciones",
    startOn: "2027-03-01",
    endOn: "2027-03-07",
    halfDay: "none",
  };

  it("pending with the approval link", () => {
    const out = renderEmail(ctx({ kind: "absence_request_pending", params }), {
      appUrl: APP,
      linkUrl: `${APP}/r/${"A".repeat(43)}`,
    });
    expect(out.subject).toContain("Eva Uno");
    expect(out.subject).toContain("Vacaciones");
    expect(out.html).toContain(`${APP}/r/`);
  });

  it("pending without link points to the portal", () => {
    const out = renderEmail(ctx({ kind: "absence_request_pending", params }), { appUrl: APP });
    expect(out.html).toContain(`${APP}/portal/team`);
    expect(out.html).not.toContain("/r/");
  });

  it("a notice to the manager never names the type", () => {
    const out = renderEmail(
      ctx({
        kind: "absence_notice",
        params: { ...params, requestKind: "notice", typeName: "Enfermedad" },
      }),
      { appUrl: APP },
    );
    expect(out.subject + out.html + out.text).not.toContain("Enfermedad");
  });

  it("decided carries the decision and the comment", () => {
    const out = renderEmail(
      ctx({
        kind: "absence_request_decided",
        params: { ...params, status: "rejected", deciderName: "Leo", decisionComment: "Cierre" },
      }),
      { appUrl: APP },
    );
    expect(out.subject).toContain("no fue aprobado");
    expect(out.text).toContain("Cierre");
  });

  it("escapes names and comments and keeps the subject on one line (T10)", () => {
    const out = renderEmail(
      ctx({
        kind: "absence_request_decided",
        params: {
          ...params,
          requesterName: 'Eva <img src=x onerror="a()">\r\nBcc: x@evil.test',
          typeName: "Vac<b>aciones</b>",
          status: "rejected",
          deciderName: "Leo <script>",
          decisionComment: "No <script>alert(1)</script>\nSubject: otro",
        },
      }),
      { appUrl: APP },
    );
    expect(out.subject).not.toMatch(/[\r\n]/);
    expect(out.html).not.toContain("<script>");
    expect(out.html).not.toContain("<img");
    expect(out.html).not.toContain("<b>aciones");
    expect(out.html).toContain("&lt;script&gt;");
  });
});

describe("B16 template extras", () => {
  it("expands live company blocks and fills their variables", () => {
    const out = renderEmail(
      ctx({
        template: {
          subject: "Hola",
          body: '<p>Texto</p><div data-block="firma"></div><div data-block="gone"></div>',
        },
        blocks: { firma: "<p>Saludos, {{razon_social}}</p>" },
        variables: { razon_social: "Acme SA" },
      }),
      { appUrl: APP },
    );
    expect(out.html).toContain("Saludos, Acme SA");
    expect(out.html).not.toContain("data-block");
  });

  it("marks test sends and shows variables without data as [variable]", () => {
    const out = renderEmail(
      ctx({
        kind: "template_test",
        template: { subject: "Hola {{nombre}}", body: "<p>{{puesto}} en {{empresa}}</p>" },
      }),
      { appUrl: APP },
    );
    expect(out.subject).toBe("[Prueba] Hola [nombre]");
    expect(out.text).toContain("[puesto] en Acme <b>SA</b>");
  });
});

describe("B20 onboarding mails", () => {
  const link = "https://huma-staging.sekai.com.ar/p/tok";
  it("pulse: check-in, identified notice, link, never answers", () => {
    const out = renderEmail(
      ctx({
        kind: "onboarding_pulse",
        params: {
          audience: "buddy",
          stage: "first_week",
          subjectFirstName: "<script>x</script>",
          expiresAt: "2027-01-20T13:00:00Z",
          answers: { bd_comment: "secreto" },
        },
      }),
      { appUrl: APP, linkUrl: link },
    );
    expect(out.subject).not.toMatch(/[\r\n]/);
    expect(out.html).not.toContain("<script>");
    expect(out.html).toContain("&lt;script&gt;");
    expect(out.text).toContain("no es anónimo");
    expect(out.text).not.toMatch(/encuesta anónima/i);
    expect(out.text).not.toContain("secreto");
    expect(out.html).toContain(link);
  });
  it("pulse without a link fails (the worker suppresses nothing silently)", () => {
    expect(() =>
      renderEmail(ctx({ kind: "onboarding_pulse_reminder", params: {} }), { appUrl: APP }),
    ).toThrow(RenderError);
  });
  it("help request: name only, header-safe subject", () => {
    const out = renderEmail(
      ctx({
        kind: "onboarding_help_requested",
        params: { employeeFirstName: "Ana\nBcc: x", employeeLastName: "Pérez" },
      }),
      { appUrl: APP },
    );
    expect(out.subject).not.toMatch(/[\r\n]/);
    expect(out.subject).toContain("Ana");
    expect(out.html).toContain("/dashboard/onboarding-health");
  });
  it("digest: counts and reasons in words", () => {
    const out = renderEmail(
      ctx({
        kind: "onboarding_digest",
        params: {
          counts: { checkIn: 1, overdue: 2, noBuddy: 0 },
          items: [
            { name: "Bruno", reason: "no_buddy" },
            { name: "X", reason: "low_overall" },
          ],
        },
      }),
      { appUrl: APP },
    );
    expect(out.text).toContain("Bruno: todavía no tiene referente");
    expect(out.text).not.toContain("low_overall");
    expect(out.text).toContain("tareas vencidas: 2");
  });
});

describe("security mails (B21 T2b)", () => {
  it("renders the new-passkey notice with the name escaped, without company", () => {
    const out = renderEmail(
      ctx({
        kind: "security_passkey_added",
        org: null,
        recipient: { firstName: "Ana", locale: "en" },
        params: { passkeyName: "<img src=x>\r\nBcc: y" },
      }),
      { appUrl: APP },
    );
    expect(out.subject).toBe("You registered a new passkey in HUMA");
    expect(out.html).not.toContain("<img src=x>");
    expect(out.html).toContain("&lt;img src=x&gt;");
    expect(out.text).not.toContain("\r");
    expect(out.html).toContain(`${APP}/dashboard/account`);
  });
  it("falls back to the text without name", () => {
    const out = renderEmail(ctx({ kind: "security_passkey_added", org: null, params: {} }), {
      appUrl: APP,
    });
    expect(out.subject).toBe("Registraste una passkey nueva en HUMA");
    expect(out.text).toContain("Se registró una passkey nueva en tu cuenta de HUMA.");
  });
});

describe("recruiting mails (B12 review)", () => {
  it("rejection names company and vacancy, never a reason", () => {
    const out = renderEmail(
      ctx({ kind: "recruiting_rejection", params: { jobTitle: "Analista", applicationId: "x" } }),
      { appUrl: APP },
    );
    expect(out.subject).toBe("Tu postulación en Acme <b>SA</b>");
    expect(out.text).toContain("Gracias por postularte a Analista en Acme <b>SA</b>.");
    expect(out.html).not.toContain("<b>SA</b>");
    expect(out.text).not.toMatch(/motivo|nota/i);
  });

  it("apply verification names company and vacancy", () => {
    const out = renderEmail(
      ctx({ kind: "recruiting_apply_verification", params: { jobTitle: "Analista" } }),
      { appUrl: APP, linkUrl: `${APP}/careers/confirm?t=x` },
    );
    expect(out.subject).toBe("Confirmá tu correo para postularte en Acme <b>SA</b>");
    expect(out.text).toContain("Recibimos tu postulación a Analista en Acme <b>SA</b>.");
  });

  it("public-apply pause alert links to the settings and never states thresholds", () => {
    const out = renderEmail(
      ctx({ kind: "recruiting_apply_paused", params: { pausedUntil: "2026-12-10T18:00:00Z" } }),
      { appUrl: APP },
    );
    expect(out.subject).toBe("Pausamos las postulaciones del portal de Acme <b>SA</b>");
    expect(out.text).toContain("quedaron en pausa hasta el");
    expect(out.text).toContain(`${APP}/dashboard/settings/recruiting`);
    expect(out.text).not.toMatch(/\b(150|300|100)\b/);
    // A pause of hours: the time and its zone, not just the day.
    expect(out.text).toContain("15:00");
    expect(out.text).toContain("podés reanudarlas desde Ajustes → Selección");
  });

  it("public-apply pause by the daily cap does not offer a resume that would not reopen", () => {
    const out = renderEmail(
      ctx({
        kind: "recruiting_apply_paused",
        params: { pausedUntil: "2026-12-11T00:00:00Z", reason: "daily_cap" },
      }),
      { appUrl: APP },
    );
    expect(out.text).toContain("cuando se renueva el cupo del día");
    expect(out.text).not.toContain("podés reanudarlas");
  });
});
