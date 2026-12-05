import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseEnvFile } from "./env";
import {
  configPorts,
  defaultPrefix,
  isValidPrefix,
  isValidStackName,
  rewriteConfig,
  statusToExports,
} from "./private-stack";

const config = readFileSync("supabase/config.jsonc", "utf8");

describe("private stack", () => {
  it("derives a stable prefix that is never the shared one", () => {
    expect(defaultPrefix("b11-t1")).toBe(defaultPrefix("b11-t1"));
    for (const name of ["a", "b", "agent-1", "agent-2", "b9", "b11-t1", "x-y-z"]) {
      const p = defaultPrefix(name);
      expect(isValidPrefix(p)).toBe(true);
      expect(p).not.toBe("443");
    }
    expect(new Set(["a", "b", "c", "d", "e", "f"].map(defaultPrefix)).size).toBeGreaterThan(1);
  });

  it("validates names and prefixes", () => {
    expect(isValidStackName("b11-t1")).toBe(true);
    expect(isValidStackName("../x")).toBe(false);
    expect(isValidStackName("A")).toBe(false);
    expect(isValidPrefix("446")).toBe(true);
    expect(isValidPrefix("443")).toBe(false);
    expect(isValidPrefix("7000")).toBe(false);
  });

  it("rewrites project_id, every 443xx port and inspector_port", () => {
    const out = rewriteConfig(config, "b11", "446");
    expect(out).toMatch(/"project_id": "huma-b11"/);
    expect(out).not.toMatch(/\b443\d{2}\b/);
    expect(out).toMatch(/"inspector_port": 44683/);
    const ports = configPorts(out);
    expect(ports).toContain(44621);
    expect(ports).toContain(44622);
    expect(ports.every((p) => String(p).startsWith("446"))).toBe(true);
    // Only the ports change: same number of lines.
    expect(out.split("\n").length).toBe(config.split("\n").length);
  });

  it("maps supabase status to shell exports", () => {
    const status =
      'API_URL="http://127.0.0.1:44621"\nDB_URL="x"\nPUBLISHABLE_KEY="pk"\nSECRET_KEY="sk"\n';
    expect(statusToExports(status)).toEqual([
      'export SUPABASE_URL="http://127.0.0.1:44621"',
      'export SUPABASE_PUBLISHABLE_KEY="pk"',
      'export SUPABASE_SECRET_KEY="sk"',
    ]);
  });
});

describe("parseEnvFile (--env-file)", () => {
  it("parses KEY=value lines, strips quotes and ignores comments", () => {
    expect(
      parseEnvFile('# c\nSUPABASE_URL="https://x.supabase.co"\nexport A=1\n\nbad line\n'),
    ).toEqual({ SUPABASE_URL: "https://x.supabase.co", A: "1" });
  });
});
