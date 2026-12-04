import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { catalogs } from "@/locales";

const SRC = join(__dirname, "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "locales" ? [] : sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !name.endsWith(".test.ts") ? [path] : [];
  });
}

const base = (key: string) => key.replace(/_(zero|one|two|few|many|other)$/, "");

describe("locales", () => {
  it("English and Spanish define the same keys", () => {
    const es = Object.keys(catalogs.es).sort();
    const en = Object.keys(catalogs.en).sort();
    expect(en.filter((k) => !catalogs.es[k])).toEqual([]);
    expect(es.filter((k) => !catalogs.en[k])).toEqual([]);
  });

  it("every literal key used in the code exists in Spanish", () => {
    const known = new Set(Object.keys(catalogs.es).map(base));
    const missing = new Set<string>();
    for (const file of sourceFiles(SRC)) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/\b(?:t|translate)\(\s*["'`]([a-zA-Z0-9_.-]+)["'`]/g)) {
        if (!known.has(m[1])) missing.add(`${m[1]} (${file.slice(SRC.length + 1)})`);
      }
    }
    expect([...missing]).toEqual([]);
  });

  it("placeholders match between languages", () => {
    const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    const diff = Object.keys(catalogs.es).filter(
      (k) => catalogs.en[k] && vars(catalogs.es[k]).join() !== vars(catalogs.en[k]).join(),
    );
    expect(diff).toEqual([]);
  });
});
