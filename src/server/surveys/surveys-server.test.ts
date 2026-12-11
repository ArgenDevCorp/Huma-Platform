import { describe, expect, it, vi } from "vitest";
import { deriveLinkToken, hashLinkToken } from "../links";
import { renderContextSchema } from "../email/context";
import { renderEmail } from "../email/render";
import { linkUrlFor } from "../email/worker";
import { mapSurveyDbError, SurveyError } from "./errors";
import { resolveSurvey, submitSurvey, type PublicDeps } from "./public";
import { closedQuarters, launchSurvey, previewAudience } from "./service";
import { runSurveyTick, type SurveyTickDeps } from "./tick";

vi.mock("../supabase", () => ({
  createAdminClient: () => {
    throw new Error("no admin client in unit tests");
  },
}));

const TOKEN = "A".repeat(43);

describe("mapSurveyDbError", () => {
  it.each([
    [{ code: "42501" }, "forbidden"],
    [{ code: "P0002" }, "not_found"],
    [{ code: "P0001", message: "audience_too_small" }, "audience_too_small"],
    [{ code: "P0001", message: "audience_changed" }, "audience_changed"],
    [{ code: "P0001", message: "campaign_not_open" }, "campaign_not_open"],
    [{ code: "P0001", message: "lifecycle_already_open" }, "lifecycle_already_open"],
    [{ code: "P0001", message: "something else" }, "invalid"],
    [{ code: "22023" }, "invalid"],
    [{ code: "XX000" }, "failed"],
  ])("%j → %s", (error, code) => {
    expect(mapSurveyDbError(error)).toBe(code);
  });
});

function publicDeps(data: unknown, error: { code?: string } | null = null) {
  const rpc = vi.fn(async () => ({ data, error }));
  const deps: PublicDeps = { rpc, logoUrl: (p) => (p ? `https://cdn/${p}` : null) };
  return { deps, rpc };
}

describe("public survey flow", () => {
  it("answers invalid without a lookup for malformed tokens", async () => {
    const { deps, rpc } = publicDeps({ status: "open" });
    for (const bad of ["", "short", `${TOKEN}x`, `${TOKEN.slice(0, 42)}+`]) {
      expect(await resolveSurvey(bad, "1.2.3.4", deps)).toEqual({ status: "invalid" });
      expect(await submitSurvey(bad, {}, "1.2.3.4", deps)).toEqual({ status: "invalid" });
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("sends only the hash and the IP, and returns no data about the person", async () => {
    const { deps, rpc } = publicDeps({
      status: "open",
      org: { displayName: "Acme", logoPath: "org/logo.png" },
      campaign: { name: "Clima", closesAt: "2026-12-20T00:00:00Z" },
      questions: [{ id: "a", type: "scale", text: "A", required: true }],
      employee: { name: "should never pass" },
    });
    const r = await resolveSurvey(TOKEN, "1.2.3.4", deps);
    expect(rpc).toHaveBeenCalledWith("survey_resolve", {
      p_token_hash: await hashLinkToken(TOKEN),
      p_ip: "1.2.3.4",
    });
    expect(r).toEqual({
      status: "open",
      org: { displayName: "Acme", logoUrl: "https://cdn/org/logo.png" },
      // Defaults when the server sends no terms: anonymous, the current minimum (3).
      campaign: {
        name: "Clima",
        closesAt: "2026-12-20T00:00:00Z",
        minGroup: 3,
        identityMode: "anonymous",
        identityFields: [],
      },
      questions: [{ id: "a", type: "scale", text: "A", required: true }],
    });
    expect(JSON.stringify(r)).not.toContain("should never pass");
  });

  it("passes the closed states through and maps bad answers", async () => {
    for (const status of ["responded", "closed", "invalid", "rate_limited"]) {
      expect(await resolveSurvey(TOKEN, null, publicDeps({ status }).deps)).toEqual({ status });
    }
    expect(
      await submitSurvey(TOKEN, { a: 9 }, null, publicDeps(null, { code: "22023" }).deps),
    ).toEqual({
      status: "invalid_answers",
    });
    expect(await submitSurvey(TOKEN, { a: 3 }, null, publicDeps({ status: "ok" }).deps)).toEqual({
      status: "ok",
    });
    await expect(resolveSurvey(TOKEN, null, publicDeps({ status: "weird" }).deps)).rejects.toThrow(
      SurveyError,
    );
  });
});

describe("runSurveyTick", () => {
  it("closes, reminds and issues lifecycle invitations in that order", async () => {
    const calls: string[] = [];
    const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
      calls.push(fn);
      if (fn === "survey_close_expired") return { data: 2, error: null };
      if (fn === "survey_due_reminders") return { data: 5, error: null };
      if (fn === "survey_lifecycle_due") {
        return {
          data: [
            { organization_id: "o", campaign_id: "c1", employee_id: "e1" },
            { organization_id: "o", campaign_id: "c1", employee_id: "e2" },
          ],
          error: null,
        };
      }
      return { data: (args.p_items as unknown[]).length, error: null };
    });
    let n = 0;
    const deps: SurveyTickDeps = {
      rpc,
      newLink: async () => ({ nonce: `n${(n += 1)}`, tokenHash: `h${n}` }),
    };
    const report = await runSurveyTick(deps, new Date("2026-12-05T10:05:00Z"));
    expect(calls).toEqual([
      "survey_close_expired",
      "survey_due_reminders",
      "survey_lifecycle_due",
      "survey_issue_lifecycle_invites",
    ]);
    expect(report).toEqual({ closed: 2, reminded: 5, lifecycle: 2 });
    expect(rpc.mock.calls[3][1]).toEqual({
      p_items: [
        { campaignId: "c1", employeeId: "e1", tokenNonce: "n1", tokenHash: "h1" },
        { campaignId: "c1", employeeId: "e2", tokenNonce: "n2", tokenHash: "h2" },
      ],
    });
  });

  it("keeps going when a step fails and issues nothing without the secret", async () => {
    const rpc = vi.fn(async (fn: string) => {
      if (fn === "survey_close_expired") return { data: null, error: { code: "XX000" } };
      if (fn === "survey_lifecycle_due") {
        return {
          data: [{ organization_id: "o", campaign_id: "c", employee_id: "e" }],
          error: null,
        };
      }
      return { data: 1, error: null };
    });
    const deps: SurveyTickDeps = {
      rpc,
      newLink: async () => {
        throw new Error("link_secret_missing");
      },
    };
    const report = await runSurveyTick(deps, new Date());
    expect(report).toEqual({ closed: null, reminded: 1, lifecycle: null });
    expect(rpc.mock.calls.map((c) => c[0])).not.toContain("survey_issue_lifecycle_invites");
  });
});

type RpcCall = { fn: string; args: Record<string, unknown> };

function fakeCtx(handler: (fn: string, args: Record<string, unknown>, i: number) => unknown) {
  const calls: RpcCall[] = [];
  const db = {
    rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      const out = handler(fn, args, calls.length);
      return out && typeof out === "object" && "error" in out
        ? (out as { data: unknown; error: unknown })
        : { data: out, error: null };
    }),
  };
  const ctx = { db, orgId: "org-1", ip: "1.2.3.4", access: {} } as never;
  return { ctx, calls };
}

const eligible = (n: number) => Array.from({ length: n }, (_, i) => `e${i}`);
const launchInput = {
  templateId: null,
  name: "Clima",
  categoryKey: "climate" as const,
  questions: [{ id: "a", type: "scale" as const, text: "A" }],
  audience: { type: "all" as const },
  closesAt: "2026-12-20T00:00:00Z",
  reminderOffsetsDays: [3],
};
let k = 0;
let staged: { orgId: string; invites: unknown[] }[] = [];
const okLink = {
  newLink: async () => ({ nonce: `n${(k += 1)}`, tokenHash: `h${k}` }),
  stageInvites: async (orgId: string, invites: unknown[]) => {
    staged.push({ orgId, invites });
  },
};

describe("survey launch", () => {
  it("returns only counts from the preview (no employee ids to the browser)", async () => {
    const { ctx } = fakeCtx(() => ({ eligible: eligible(7), excludedNoEmail: 2, warning: null }));
    expect(await previewAudience(ctx, { type: "all" })).toEqual({
      eligible: 7,
      excludedNoEmail: 2,
      warning: null,
      minGroup: 3,
    });
  });

  it("generates one derived link per eligible employee and calls launch_survey", async () => {
    const { ctx, calls } = fakeCtx((fn) =>
      fn === "survey_launch_preview"
        ? { eligible: eligible(6), excludedNoEmail: 1, warning: null }
        : { campaignId: "c1", invited: 6, excludedNoEmail: 1, warning: "similar_audience" },
    );
    const r = await launchSurvey(ctx, launchInput, okLink);
    expect(r).toEqual({
      campaignId: "c1",
      invited: 6,
      excludedNoEmail: 1,
      warning: "similar_audience",
    });
    const launch = calls.find((c) => c.fn === "launch_survey")!;
    const invites = launch.args.p_invites as {
      employeeId: string;
      tokenNonce: string;
      tokenHash: string;
    }[];
    expect(invites.map((i) => i.employeeId)).toEqual(eligible(6));
    expect(new Set(invites.map((i) => i.tokenHash)).size).toBe(6);
    expect(JSON.stringify(launch.args)).not.toContain('token"');
  });

  it("stages the exact invite set with the service role before launch_survey", async () => {
    staged = [];
    const { ctx, calls } = fakeCtx((fn) =>
      fn === "survey_launch_preview"
        ? { eligible: eligible(5), excludedNoEmail: 0, warning: null }
        : { campaignId: "c3", invited: 5 },
    );
    await launchSurvey(ctx, launchInput, okLink);
    const launch = calls.find((c) => c.fn === "launch_survey")!;
    expect(staged).toEqual([{ orgId: "org-1", invites: launch.args.p_invites }]);
  });

  it("retries once when the audience changed", async () => {
    let launches = 0;
    const { ctx, calls } = fakeCtx((fn) => {
      if (fn === "survey_launch_preview") return { eligible: eligible(5), excludedNoEmail: 0 };
      launches += 1;
      return launches === 1
        ? { data: null, error: { code: "P0001", message: "audience_changed" } }
        : { campaignId: "c2", invited: 5 };
    });
    expect((await launchSurvey(ctx, launchInput, okLink)).campaignId).toBe("c2");
    expect(calls.filter((c) => c.fn === "survey_launch_preview")).toHaveLength(2);
  });

  it("refuses small audiences and a missing secret before writing", async () => {
    const small = fakeCtx(() => ({ eligible: eligible(2), excludedNoEmail: 0 }));
    await expect(launchSurvey(small.ctx, launchInput, okLink)).rejects.toThrow(
      "audience_too_small",
    );
    expect(small.calls.map((c) => c.fn)).not.toContain("launch_survey");

    const noSecret = fakeCtx(() => ({ eligible: eligible(9) }));
    await expect(
      launchSurvey(noSecret.ctx, launchInput, {
        newLink: async () => {
          throw new Error("link_secret_missing");
        },
        stageInvites: okLink.stageInvites,
      }),
    ).rejects.toThrow("link_secret_missing");
    expect(noSecret.calls).toHaveLength(0);
  });
});

describe("lifecycle periods", () => {
  it("lists only closed calendar quarters, newest first", () => {
    expect(closedQuarters("2026-02-10T00:00:00Z", new Date("2026-12-05T00:00:00Z"))).toEqual([
      "2026-Q3",
      "2026-Q2",
      "2026-Q1",
    ]);
    expect(closedQuarters("2026-11-01T00:00:00Z", new Date("2026-12-05T00:00:00Z"))).toEqual([]);
  });
});

describe("survey mails", () => {
  const SECRET = "huma-test-link-signing-secret-0123456789";
  it("builds /s/<token> links with the survey purpose", async () => {
    const token = await deriveLinkToken(SECRET, "survey", "AAECAwQFBgcICQoLDA0ODw");
    expect(linkUrlFor("survey", "https://app.example", token)).toBe(
      `https://app.example/s/${token}`,
    );
  });

  it.each(["survey_invitation", "survey_reminder"])(
    "renders %s with the anonymity notice",
    (kind) => {
      const ctx = renderContextSchema.parse({
        kind,
        org: { displayName: "Acme <b>", locale: "es", timezone: "America/Argentina/Buenos_Aires" },
        recipient: { firstName: "Ana" },
        params: { campaignName: "Clima\r\nBcc: x", closesAt: "2026-12-20T03:00:00Z" },
        link: { purpose: "survey", nonce: "AAECAwQFBgcICQoLDA0ODw", expiresAt: null },
      });
      const out = renderEmail(ctx, {
        appUrl: "https://app.example",
        linkUrl: "https://app.example/s/x",
      });
      expect(out.subject).not.toMatch(/[\r\n]/);
      expect(out.subject).toContain("Clima Bcc: x");
      expect(out.text).toContain("grupos de 3 personas o más");
      expect(out.text).toContain("20 de diciembre de 2026");
      expect(out.html).toContain('href="https://app.example/s/x"');
      expect(out.html).not.toContain("<b>");
      expect(() => renderEmail(ctx, { appUrl: "https://app.example" })).toThrow(
        "render_missing_link",
      );
    },
  );

  it.each(["survey_invitation", "survey_reminder"])(
    "renders %s of an identified campaign without the anonymity promise",
    (kind) => {
      const ctx = renderContextSchema.parse({
        kind,
        org: { displayName: "Acme", locale: "es", timezone: "America/Argentina/Buenos_Aires" },
        recipient: { firstName: "Ana" },
        params: {
          campaignName: "Clima",
          minGroup: 3,
          identityFields: ["name", "position", "team"],
        },
        link: { purpose: "survey", nonce: "AAECAwQFBgcICQoLDA0ODw", expiresAt: null },
      });
      const out = renderEmail(ctx, {
        appUrl: "https://app.example",
        linkUrl: "https://app.example/s/x",
      });
      expect(out.text).toContain("Esta encuesta no es anónima");
      // A natural list, like the answer page ("nombre, puesto y equipo").
      expect(out.text).toContain("nombre, puesto y equipo");
      expect(out.text).not.toContain("anónimas");
    },
  );

  it("prints the campaign minimum in the anonymity notice", () => {
    const ctx = renderContextSchema.parse({
      kind: "survey_invitation",
      org: { displayName: "Acme", locale: "es", timezone: "America/Argentina/Buenos_Aires" },
      recipient: { firstName: "Ana" },
      params: { campaignName: "Clima", minGroup: 3 },
      link: { purpose: "survey", nonce: "AAECAwQFBgcICQoLDA0ODw", expiresAt: null },
    });
    const out = renderEmail(ctx, {
      appUrl: "https://app.example",
      linkUrl: "https://app.example/s/x",
    });
    expect(out.text).toContain("grupos de 3 personas o más");
  });
});

describe("lifecycle templates", () => {
  /** Chainable fake of `db.from(table)...` resolving to the rows of `tables[table]`. */
  function fakeDb(tables: Record<string, unknown>, rpcs: RpcCall[]) {
    const from = (table: string) => {
      const result = { data: tables[table] ?? null, error: null };
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in", "is", "order"]) chain[m] = () => chain;
      chain.maybeSingle = async () => result;
      chain.then = (ok: (v: unknown) => unknown) => Promise.resolve(result).then(ok);
      return chain;
    };
    return {
      from,
      rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
        rpcs.push({ fn, args });
        if (fn === "upsert_survey_template") return { data: "tpl-id", error: null };
        return { data: null, error: null };
      }),
    };
  }
  const edit = { surveys: "edit" } as never;

  it("copies only the missing, enabled lifecycle templates (editors only)", async () => {
    const { ensureLifecycleTemplates } = await import("./service");
    const rpcs: RpcCall[] = [];
    const db = fakeDb(
      {
        survey_templates: [{ huma_key: "lifecycle-exit" }],
        survey_settings: null,
        organizations: { default_locale: "es" },
      },
      rpcs,
    );
    const ctx = { db, orgId: "org-1", ip: null, access: edit } as never;
    expect(await ensureLifecycleTemplates(ctx)).toBe(1);
    expect(rpcs).toHaveLength(1);
    const payload = rpcs[0].args.p_payload as {
      humaKey: string;
      categoryKey: string;
      name: string;
    };
    expect(payload).toMatchObject({ humaKey: "lifecycle-onboarding", categoryKey: "lifecycle" });
    expect(payload.name).toBe("Primer mes en la empresa");

    const viewer = { db, orgId: "org-1", ip: null, access: { surveys: "view" } } as never;
    expect(await ensureLifecycleTemplates(viewer)).toBe(0);
  });

  it("skips kinds the company turned off", async () => {
    const { ensureLifecycleTemplates } = await import("./service");
    const rpcs: RpcCall[] = [];
    const db = fakeDb(
      {
        survey_templates: [],
        survey_settings: { lifecycle_onboarding_enabled: false, lifecycle_exit_enabled: true },
        organizations: { default_locale: "en" },
      },
      rpcs,
    );
    const ctx = { db, orgId: "org-1", ip: null, access: edit } as never;
    expect(await ensureLifecycleTemplates(ctx)).toBe(1);
    expect(rpcs[0].args.p_payload as { humaKey: string; name: string }).toMatchObject({
      humaKey: "lifecycle-exit",
      name: "Exit survey",
    });
  });

  it("prints the link expiry when the campaign has no closing date", () => {
    const ctx = renderContextSchema.parse({
      kind: "survey_invitation",
      org: { displayName: "Acme", locale: "es", timezone: "America/Argentina/Buenos_Aires" },
      params: { campaignName: "Primer mes", closesAt: null },
      link: {
        purpose: "survey",
        nonce: "AAECAwQFBgcICQoLDA0ODw",
        expiresAt: "2026-12-26T12:00:00Z",
      },
    });
    const out = renderEmail(ctx, {
      appUrl: "https://app.example",
      linkUrl: "https://app.example/s/x",
    });
    expect(out.text).toContain("hasta el 26 de diciembre de 2026");
  });
});
