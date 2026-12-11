import { describe, expect, it } from "vitest";
import { templatesListState } from "./dialog-state";

const base = { isLoading: false, isError: false, published: 0, canEditTemplates: false };

describe("templatesListState (PL-10)", () => {
  it("shows the form when there are published templates, even if a refetch failed", () => {
    expect(templatesListState({ ...base, published: 2 })).toBe("ready");
    expect(templatesListState({ ...base, published: 1, isError: true })).toBe("ready");
  });
  it("tells a load error apart from an empty list", () => {
    expect(templatesListState({ ...base, isError: true })).toBe("error");
    expect(templatesListState({ ...base, isLoading: true })).toBe("loading");
  });
  it("points template editors to create one and everyone else to an administrator", () => {
    expect(templatesListState({ ...base, canEditTemplates: true })).toBe("empty-create");
    expect(templatesListState(base)).toBe("empty-ask");
  });
});
