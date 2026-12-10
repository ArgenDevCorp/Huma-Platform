import { beforeEach, describe, expect, it } from "vitest";
import {
  emptyApplyValue,
  type ApplyDefinition,
} from "@/components/recruiting/careers/apply/apply-model";
import {
  clearCompanyDrafts,
  DRAFT_TTL_MS,
  draftKey,
  hasDraftContent,
  loadDraft,
  saveDraft,
} from "./apply-draft";

class MemoryStorage {
  private items = new Map<string, string>();
  get length() {
    return this.items.size;
  }
  key(index: number) {
    return [...this.items.keys()][index] ?? null;
  }
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.items.set(key, value);
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
}

const definition: ApplyDefinition = {
  questionsVersion: 1,
  privacyVersion: 1,
  privacyText: "Aviso",
  contactFields: { phone: "optional" },
  questions: [
    { id: "years", label: "Años", required: true, type: "short_text", maxLength: 300 },
    { id: "remote", label: "¿Remoto?", required: false, type: "yes_no" },
  ],
};
const typed = {
  ...emptyApplyValue,
  firstName: "Ada",
  email: "ada@qa.huma-test.ar",
  phone: "1155550000",
  answers: { years: "5", remote: "yes" },
  acceptedPrivacy: true,
  cv: new File(["%PDF"], "cv.pdf"),
};
const key = draftKey("andina", "analista");
let storage: MemoryStorage;
const NOW = 1_800_000_000_000;

beforeEach(() => {
  storage = new MemoryStorage();
});

describe("local application draft", () => {
  it("keeps what was typed, never the CV or the consent", () => {
    saveDraft(storage, key, definition, typed, NOW);
    const raw = storage.getItem(key) ?? "";
    expect(raw).not.toContain("acceptedPrivacy");
    expect(raw).not.toContain("cv");
    expect(raw).not.toContain("requestId");
    const restored = loadDraft(storage, key, definition, NOW + 1000);
    expect(restored).toMatchObject({
      firstName: "Ada",
      email: "ada@qa.huma-test.ar",
      phone: "1155550000",
      answers: { years: "5", remote: "yes" },
      acceptedPrivacy: false,
      cv: null,
    });
  });

  it("does not keep an untouched form", () => {
    expect(hasDraftContent(emptyApplyValue)).toBe(false);
    saveDraft(storage, key, definition, emptyApplyValue, NOW);
    expect(storage.length).toBe(0);
  });

  it("expires after 24 hours and removes itself", () => {
    saveDraft(storage, key, definition, typed, NOW);
    expect(loadDraft(storage, key, definition, NOW + DRAFT_TTL_MS + 1)).toBeNull();
    expect(storage.getItem(key)).toBeNull();
  });

  it("reconciles with a newer form version", () => {
    saveDraft(storage, key, definition, typed, NOW);
    const changed: ApplyDefinition = {
      ...definition,
      questionsVersion: 2,
      contactFields: {},
      questions: [
        // Same id, new type: the old answer no longer fits.
        { id: "remote", label: "Modalidad", required: false, type: "short_text", maxLength: 300 },
        { id: "years", label: "Años", required: true, type: "short_text", maxLength: 300 },
      ],
    };
    const restored = loadDraft(storage, key, changed, NOW + 1000);
    expect(restored?.answers).toEqual({ years: "5" });
    // The phone is no longer asked.
    expect(restored?.phone).toBe("");
  });

  it("throws away anything it cannot read", () => {
    storage.setItem(key, "{not json");
    expect(loadDraft(storage, key, definition, NOW)).toBeNull();
    storage.setItem(key, JSON.stringify({ v: 1, savedAt: NOW, value: { firstName: 1 } }));
    expect(loadDraft(storage, key, definition, NOW)).toBeNull();
    expect(storage.getItem(key)).toBeNull();
  });

  it("clears every draft of a company after confirming", () => {
    saveDraft(storage, draftKey("andina", "a"), definition, typed, NOW);
    saveDraft(storage, draftKey("andina", "b"), definition, typed, NOW);
    saveDraft(storage, draftKey("andinas", "c"), definition, typed, NOW);
    clearCompanyDrafts(storage, "andina");
    expect(storage.length).toBe(1);
    expect(storage.getItem(draftKey("andinas", "c"))).not.toBeNull();
  });

  it("survives a storage that throws", () => {
    const broken = {
      length: 0,
      key: () => null,
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    };
    expect(() => saveDraft(broken, key, definition, typed, NOW)).not.toThrow();
    expect(loadDraft(broken, key, definition, NOW)).toBeNull();
  });
});
