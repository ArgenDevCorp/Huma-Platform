import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { isTemplateContext, mergeTemplateExtras, supabaseQueue } from "./queue";

describe("mergeTemplateExtras (B16)", () => {
  it("only applies to template kinds", () => {
    expect(isTemplateContext({ kind: "template" })).toBe(true);
    expect(isTemplateContext({ kind: "template_test" })).toBe(true);
    expect(isTemplateContext({ kind: "invitation" })).toBe(false);
    expect(isTemplateContext(null)).toBe(false);
  });
  it("adds blocks and company variables without overriding the context", () => {
    const out = mergeTemplateExtras(
      { kind: "template", variables: { nombre: "Ana", razon_social: "Ctx" }, template: null },
      {
        blocks: { firma: "<p>x</p>" },
        variables: { razon_social: "Extra", cuit_empresa: "30-1" },
        template: { subject: "s", body: "b" },
      },
    );
    expect(out.variables).toEqual({ nombre: "Ana", razon_social: "Ctx", cuit_empresa: "30-1" });
    expect(out.blocks).toEqual({ firma: "<p>x</p>" });
    expect(out.template).toEqual({ subject: "s", body: "b" });
  });
  it("tolerates an empty extras answer", () => {
    expect(mergeTemplateExtras({ kind: "automation" }, {})).toMatchObject({ blocks: {} });
  });
});

describe("renderContext routing (B12 rejection mail)", () => {
  it("reads the rejection context from its own RPC, which checks the application", async () => {
    const superseded = { kind: "recruiting_rejection", params: { superseded: true } };
    const rpc = vi.fn(async (name: string) => ({
      data:
        name === "email_render_context" ? { kind: "recruiting_rejection", params: {} } : superseded,
      error: null,
    }));
    const queue = supabaseQueue({ rpc } as unknown as SupabaseClient);
    expect(await queue.renderContext("o1")).toEqual(superseded);
    expect(rpc).toHaveBeenCalledWith("email_recruiting_rejection_context", { p_id: "o1" });
  });
});
