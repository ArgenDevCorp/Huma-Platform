import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..", "..", "..");
const spec = readFileSync(join(ROOT, "docs", "api", "ats-v1.openapi.yaml"), "utf8");

describe("ATS API v1 OpenAPI document", () => {
  it("documents every /api/v1 route file and nothing else", () => {
    const routes = readdirSync(join(ROOT, "src", "routes"))
      .filter((name) => name.startsWith("api.v1."))
      .map((name) =>
        `/${name.replace(/\.ts$/, "")}`.replace(/\./g, "/").replace(/\$(\w+)/g, "{$1}"),
      )
      .sort();
    const documented = [...spec.matchAll(/^ {2}(\/api\/v1\/\S+):$/gm)].map((m) => m[1]).sort();
    expect(documented).toEqual(routes);
  });

  it("lists every error code the handler can return", async () => {
    const handler = readFileSync(join(__dirname, "handler.ts"), "utf8");
    const codes = new Set(
      [...handler.matchAll(/new ApiError\(\d{3}, "([a-z_]+)"/g)].map((m) => m[1]),
    );
    for (const code of ["idempotency_conflict", "job_not_open", "capacity_reached"])
      codes.add(code);
    for (const code of codes) expect(spec).toContain(`- ${code}`);
  });
});
