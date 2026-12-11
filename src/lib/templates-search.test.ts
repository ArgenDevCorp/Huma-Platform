import { describe, expect, it } from "vitest";
import { parseTemplatesSearch, templatesTab } from "./templates-search";

describe("parseTemplatesSearch", () => {
  it("keeps a known tab and leaves the default out", () => {
    expect(parseTemplatesSearch({ tab: "documents" })).toEqual({ tab: "documents" });
    expect(parseTemplatesSearch({ tab: "blocks" })).toEqual({ tab: "blocks" });
    expect(parseTemplatesSearch({ tab: "history" })).toEqual({ tab: "history" });
    expect(parseTemplatesSearch({ tab: "templates" })).toEqual({});
    expect(parseTemplatesSearch({ tab: "nope" })).toEqual({});
    expect(parseTemplatesSearch({})).toEqual({});
  });
});

describe("templatesTab", () => {
  it("defaults to the mail templates", () => {
    expect(templatesTab(undefined, false)).toBe("templates");
    expect(templatesTab(undefined, true)).toBe("templates");
  });
  it("shows history to owners and admins only", () => {
    expect(templatesTab("history", true)).toBe("history");
    expect(templatesTab("history", false)).toBe("templates");
  });
  it("keeps the other tabs for everyone", () => {
    expect(templatesTab("documents", false)).toBe("documents");
    expect(templatesTab("blocks", false)).toBe("blocks");
  });
});
