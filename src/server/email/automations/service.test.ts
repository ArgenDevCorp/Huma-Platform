import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PeopleContext } from "../../people/context";
import {
  AUTOMATION_TYPES,
  automationsDue,
  toAutomationSettings,
} from "@/lib/email-automations/model";
import {
  checkInput,
  getEmailAutomations,
  runAutomations,
  saveEmailAutomation,
  templateOptions,
  toRpcPatch,
} from "./service";

describe("toAutomationSettings", () => {
  it("returns every type in order, disabled by default", () => {
    const rows = toAutomationSettings([]);
    expect(rows.map((r) => r.type)).toEqual([...AUTOMATION_TYPES]);
    expect(
      rows.every(
        (r) =>
          !r.enabled &&
          r.sendHourLocal === 9 &&
          r.reminderDays === (r.type === "onboarding_buddy_reminder" ? 2 : 3),
      ),
    ).toBe(true);
  });

  it("accepts reminder days for the buddy reminder (B13)", () => {
    expect(() => checkInput({ type: "onboarding_buddy_reminder", reminderDays: 2 })).not.toThrow();
  });

  it("maps stored rows and ignores bad values", () => {
    const rows = toAutomationSettings([
      { type: "birthday", enabled: true, template_id: "t1", send_hour_local: 7, options: {} },
      {
        type: "document_reminder",
        enabled: true,
        template_id: null,
        send_hour_local: 99,
        options: { days: 10 },
      },
    ]);
    expect(rows[0]).toEqual({
      type: "birthday",
      enabled: true,
      templateId: "t1",
      sendHourLocal: 7,
      reminderDays: 3,
    });
    const reminder = rows.find((r) => r.type === "document_reminder")!;
    expect(reminder.sendHourLocal).toBe(9);
    expect(reminder.reminderDays).toBe(10);
  });
});

describe("automationsDue", () => {
  it("runs every 15 minutes (UTC)", () => {
    expect(automationsDue(new Date("2026-12-05T12:00:00Z"))).toBe(true);
    expect(automationsDue(new Date("2026-12-05T12:45:00Z"))).toBe(true);
    expect(automationsDue(new Date("2026-12-05T12:07:00Z"))).toBe(false);
  });
});

describe("templateOptions", () => {
  it("lists live company templates and suggests uncopied catalog entries", () => {
    const options = templateOptions([
      { id: "a", source_key: "birthday", name: "Cumple", subject: "s", body: "b" },
      { id: "b", source_key: null, name: "Archivada", archived_at: "x" },
    ]);
    expect(options[0]).toEqual({ templateId: "a", sourceKey: "birthday", name: "Cumple" });
    expect(options.some((o) => o.templateId === "b")).toBe(false);
    const catalogKeys = options.filter((o) => !o.templateId).map((o) => o.sourceKey);
    expect(catalogKeys.sort()).toEqual(["anniversary", "first_month"]);
  });
});

describe("checkInput / toRpcPatch", () => {
  it("rejects options that do not apply to the type", () => {
    expect(() => checkInput({ type: "document_reminder", template: null })).toThrow("invalid");
    expect(() => checkInput({ type: "birthday", reminderDays: 5 })).toThrow("invalid");
    expect(() => checkInput({ type: "preboarding_submitted_hr", sendHourLocal: 8 })).toThrow(
      "invalid",
    );
    expect(() => checkInput({ type: "birthday", template: null, sendHourLocal: 8 })).not.toThrow();
  });

  it("builds only the changed keys", () => {
    expect(toRpcPatch({ type: "document_reminder", reminderDays: 5 })).toEqual({
      options: { days: 5 },
    });
    expect(toRpcPatch({ type: "birthday", enabled: true }, "t1")).toEqual({
      enabled: true,
      templateId: "t1",
    });
  });
});

/** Minimal PostgREST fake: every `from()` chain resolves to the rows of that table. */
function fakeDb(tables: Record<string, unknown[]>, rpc = vi.fn()) {
  const from = (table: string) => {
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "order", "limit"]) chain[m] = () => chain;
    chain.returns = () => Promise.resolve({ data: tables[table] ?? [], error: null });
    return chain;
  };
  return { from, rpc } as unknown as SupabaseClient;
}

function ctx(over: Partial<PeopleContext>): PeopleContext {
  return {
    db: fakeDb({}),
    userId: "u1",
    orgId: "o1",
    role: "member",
    timezone: "America/Argentina/Buenos_Aires",
    ip: null,
    access: {
      payroll: "none",
      records: "none",
      onboarding: "none",
      offboarding: "none",
      documents: "none",
      calendar: "none",
      analytics: "none",
      surveys: "none",
      templates: "none",
    } as PeopleContext["access"],
    ...over,
  };
}

describe("getEmailAutomations", () => {
  it("shows a member without onboarding access nothing", async () => {
    const view = await getEmailAutomations(ctx({}));
    expect(view).toMatchObject({ automations: null, templates: null, subscription: null });
  });

  it("shows a member with onboarding:view only the own subscription", async () => {
    const c = ctx({
      db: fakeDb({ email_member_subscriptions: [{ type: "preboarding_submitted" }] }),
      access: { ...ctx({}).access, onboarding: "view" },
    });
    const view = await getEmailAutomations(c);
    expect(view.automations).toBeNull();
    expect(view.subscription).toEqual({ enabled: true });
  });

  it("shows an admin the automations", async () => {
    const c = ctx({ role: "admin", access: { ...ctx({}).access, onboarding: "edit" } });
    const view = await getEmailAutomations(c);
    expect(view.automations).toHaveLength(AUTOMATION_TYPES.length);
    expect(view.subscription).toEqual({ enabled: false });
  });
});

describe("saveEmailAutomation", () => {
  it("refuses non-admins before calling the database", async () => {
    const rpc = vi.fn();
    await expect(
      saveEmailAutomation(ctx({ db: fakeDb({}, rpc) }), { type: "birthday", enabled: true }),
    ).rejects.toThrow("forbidden");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("adopts a catalog template and saves the patch", async () => {
    const rpc = vi.fn(async (name: string, _args?: unknown) =>
      name === "copy_email_template"
        ? { data: "new-id", error: null }
        : { data: null, error: null },
    );
    await saveEmailAutomation(ctx({ role: "owner", db: fakeDb({}, rpc) }), {
      type: "birthday",
      enabled: true,
      template: { sourceKey: "birthday" },
    });
    expect(rpc.mock.calls.map((c) => c[0])).toEqual([
      "copy_email_template",
      "save_email_automation",
    ]);
    expect(rpc.mock.calls[1][1]).toEqual({
      p_org: "o1",
      p_type: "birthday",
      p_patch: { enabled: true, templateId: "new-id" },
      p_ip: null,
    });
  });

  it("maps a permission error to forbidden", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { code: "42501", message: "forbidden" } }));
    await expect(
      saveEmailAutomation(ctx({ role: "admin", db: fakeDb({}, rpc) }), {
        type: "birthday",
        enabled: false,
      }),
    ).rejects.toThrow("forbidden");
  });
});

describe("runAutomations", () => {
  it("calls the service-role RPC with the tick time", async () => {
    const rpc = vi.fn(async () => ({ data: 4, error: null }));
    const now = new Date("2026-12-05T12:00:00Z");
    expect(await runAutomations(now, fakeDb({}, rpc))).toBe(4);
    expect(rpc).toHaveBeenCalledWith("email_run_automations", { p_now: now.toISOString() });
  });

  it("throws without logging the payload", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const rpc = vi.fn(async () => ({ data: null, error: { code: "XX000", message: "secret" } }));
    await expect(runAutomations(new Date(), fakeDb({}, rpc))).rejects.toThrow(
      "email_automations_failed",
    );
    expect(JSON.stringify(err.mock.calls)).not.toContain("secret");
    err.mockRestore();
  });
});
