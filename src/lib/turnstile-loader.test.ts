import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  TURNSTILE_SCRIPT,
  getPageNonce,
  loadTurnstile,
  resetTurnstileLoaderForTests,
} from "./turnstile-loader";

type FakeScript = {
  nonce: string;
  src: string;
  async: boolean;
  onload: (() => void) | null;
  onerror: (() => void) | null;
  getAttribute: (name: string) => string | null;
};

function fakeScript(nonce = ""): FakeScript {
  return {
    nonce,
    src: "",
    async: false,
    onload: null,
    onerror: null,
    // Browsers hide the nonce attribute value once the page is parsed.
    getAttribute: () => "",
  };
}

let appended: FakeScript[];
let existing: FakeScript | null;
let win: { turnstile?: unknown };

beforeEach(() => {
  appended = [];
  existing = null;
  win = {};
  resetTurnstileLoaderForTests();
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", {
    querySelector: (sel: string) => (sel === "script[nonce]" ? existing : null),
    createElement: () => fakeScript(),
    head: { appendChild: (s: FakeScript) => appended.push(s) },
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("getPageNonce", () => {
  it("reads the nonce property of a nonced script tag", () => {
    existing = fakeScript("abc123");
    expect(getPageNonce()).toBe("abc123");
  });

  it("returns an empty string without a nonced script", () => {
    expect(getPageNonce()).toBe("");
  });
});

describe("loadTurnstile", () => {
  it("injects the script with the page nonce so strict-dynamic CSP allows its sub-loads", async () => {
    existing = fakeScript("n0nce");
    const api = { render: vi.fn(), reset: vi.fn(), remove: vi.fn() };
    const p = loadTurnstile();
    expect(appended).toHaveLength(1);
    expect(appended[0].src).toBe(TURNSTILE_SCRIPT);
    expect(appended[0].nonce).toBe("n0nce");
    expect(appended[0].async).toBe(true);
    win.turnstile = api;
    appended[0].onload?.();
    await expect(p).resolves.toBe(api);
  });

  it("shares one in-flight load across callers", () => {
    void loadTurnstile();
    void loadTurnstile();
    expect(appended).toHaveLength(1);
  });

  it("resolves immediately when Turnstile is already loaded", async () => {
    win.turnstile = { ok: true };
    await expect(loadTurnstile()).resolves.toEqual({ ok: true });
    expect(appended).toHaveLength(0);
  });

  it("allows a retry after a load error", async () => {
    const p = loadTurnstile();
    appended[0].onerror?.();
    await expect(p).rejects.toThrow("turnstile");
    void loadTurnstile();
    expect(appended).toHaveLength(2);
  });

  it("allows a retry when the script loads without exposing turnstile", async () => {
    const p = loadTurnstile();
    appended[0].onload?.();
    await expect(p).rejects.toThrow("turnstile");
    void loadTurnstile();
    expect(appended).toHaveLength(2);
  });
});
