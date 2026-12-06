import { describe, expect, it } from "vitest";
import { sanitizeTemplateHtml } from "@/lib/email-templates/rich-text";
import { customFieldsSchema, pageSettingsSchema } from "@/lib/doc-templates/schemas";
import { classifyTemplate } from "@/lib/doc-templates/variables";
import { unsupportedChars } from "../pdf/winansi";
import { DOC_TEMPLATE_CATALOG } from "./catalog";

describe("document template catalog", () => {
  it("has 7 models with unique keys", () => {
    expect(DOC_TEMPLATE_CATALOG).toHaveLength(7);
    expect(new Set(DOC_TEMPLATE_CATALOG.map((e) => e.key)).size).toBe(7);
  });

  for (const entry of DOC_TEMPLATE_CATALOG) {
    it(`${entry.key} is valid`, () => {
      expect(pageSettingsSchema.safeParse(entry.settings).success).toBe(true);
      expect(customFieldsSchema.safeParse(entry.customFields).success).toBe(true);
      for (const loc of ["es", "en"] as const) {
        const c = entry.locales[loc];
        expect(sanitizeTemplateHtml(c.body)).toBe(c.body);
        const cls = classifyTemplate(
          [{ locale: loc, title: c.title, body: c.body }],
          entry.customFields,
        );
        expect(cls.unknown).toEqual([]);
        expect(cls.undeclared).toEqual([]);
        expect(cls.restrictedInTitle).toEqual([]);
        expect(unsupportedChars(`${c.name} ${c.title} ${c.body}`)).toEqual([]);
      }
    });
  }
});
