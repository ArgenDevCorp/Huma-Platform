import { describe, expect, it } from "vitest";
import * as demoPeople from "@/lib/demo-people";
import * as demoRoster from "@/lib/demo-roster";
import { DEMO_ADDRESSES, DEMO_DOMAINS } from "./demo-addresses";

function collectEmails(value: unknown, out = new Set<string>(), seen = new Set<unknown>()) {
  if (typeof value === "string") {
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) out.add(value.toLowerCase());
    return out;
  }
  if (!value || typeof value !== "object" || seen.has(value)) return out;
  seen.add(value);
  for (const v of Object.values(value)) collectEmails(v, out, seen);
  return out;
}

describe("demo addresses", () => {
  const all = collectEmails([demoPeople, demoRoster]);

  it("covers every demo address (by domain or exactly)", () => {
    const missing = [...all].filter(
      (e) => !DEMO_DOMAINS.includes(e.split("@")[1]) && !DEMO_ADDRESSES.has(e),
    );
    expect(missing).toEqual([]);
  });

  it("has no stale exact entries", () => {
    expect([...DEMO_ADDRESSES].filter((e) => !all.has(e))).toEqual([]);
  });
});
