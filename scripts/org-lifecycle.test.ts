import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  EXCLUDED_TABLES,
  EXPORT_TABLES,
  ZipWriter,
  crc32,
  deleteConfirmError,
  exportOutError,
  orphanUsers,
  rowsToCsv,
  safeFileName,
  storedFileEntry,
} from "./org-lifecycle";

/** Minimal independent reader: walks the central directory and inflates each entry. */
function readZip(buf: Buffer): Map<string, Buffer> {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = new Map<string, Buffer>();
  for (let i = 0; i < count; i++) {
    expect(buf.readUInt32LE(p)).toBe(0x02014b50);
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const csize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    const lname = buf.readUInt16LE(local + 26);
    const start = local + 30 + lname + buf.readUInt16LE(local + 28);
    const body = buf.subarray(start, start + csize);
    const data = method === 8 ? inflateRawSync(body) : Buffer.from(body);
    expect(crc32(data)).toBe(crc);
    out.set(name, data);
    p += 46 + nameLen;
  }
  return out;
}

describe("export table list", () => {
  it("covers every public table of the migrations (exported or excluded with a reason)", () => {
    const dir = resolve(__dirname, "../supabase/migrations");
    const tables = new Set<string>();
    for (const file of readdirSync(dir)) {
      const sql = readFileSync(join(dir, file), "utf8");
      for (const m of sql.matchAll(/create table (?:if not exists )?public\.([a-z_]+)/g)) {
        tables.add(m[1]);
      }
    }
    const known = new Set([...EXPORT_TABLES.map((t) => t.table), ...Object.keys(EXCLUDED_TABLES)]);
    expect([...tables].filter((t) => !known.has(t))).toEqual([]);
    expect(tables.has("employee_sensitive")).toBe(true);
  });

  it("never exports keys, token hashes, nonces or the blind index", () => {
    expect(EXPORT_TABLES.some((t) => t.table === "org_keys")).toBe(false);
    const omitted = (table: string) => EXPORT_TABLES.find((t) => t.table === table)?.omit ?? [];
    expect(omitted("invitations")).toEqual(expect.arrayContaining(["token_hash", "token_nonce"]));
    expect(omitted("preboarding_links")).toEqual(
      expect.arrayContaining(["token_hash", "token_nonce"]),
    );
    expect(omitted("employee_sensitive")).toContain("document_hmac");
  });
});

describe("rowsToCsv", () => {
  it("neutralizes formulas, serializes JSON and drops omitted columns", () => {
    const csv = rowsToCsv(
      [
        { id: "1", name: "=HYPERLINK(1)", token_hash: "abc", params: { a: 1 }, n: -3 },
        { id: "2", name: 'Ana "A"', token_hash: "def", params: null, n: null },
      ],
      ["token_hash"],
    );
    expect(csv).toBe(
      '"id","name","params","n"\r\n' +
        '"1","\'=HYPERLINK(1)","{""a"":1}","-3"\r\n' +
        '"2","Ana ""A""","",""\r\n',
    );
  });

  it("an empty table without known columns is an empty line", () => {
    expect(rowsToCsv([])).toBe("\r\n");
  });
});

describe("zip entry names", () => {
  it("strips separators, traversal and reserved names", () => {
    expect(safeFileName("../../etc/passwd")).toBe("_._etc_passwd");
    expect(safeFileName("a\\b:c*?.pdf")).toBe("a_b_c__.pdf");
    expect(safeFileName("CON.pdf")).toBe("_CON.pdf");
    expect(safeFileName("...")).toBe("file");
    expect(safeFileName(`${"x".repeat(300)}.pdf`)).toHaveLength(100);
    expect(safeFileName("Recibo de sueldo – marzo.pdf")).toBe("Recibo de sueldo – marzo.pdf");
  });

  it("places files by area with the id prefix", () => {
    expect(
      storedFileEntry({ id: "f1", area: "employees", employee_id: "e1", original_name: "dni.pdf" }),
    ).toBe("files/employees/e1/f1-dni.pdf");
    expect(
      storedFileEntry({ id: "f2", area: "documents", employee_id: null, original_name: "a/b.pdf" }),
    ).toBe("files/documents/f2-a_b.pdf");
    expect(
      storedFileEntry({
        id: "f3",
        area: "payslips",
        employee_id: null,
        original_name: "recibo.pdf",
      }),
    ).toBe("files/payslips/f3-recibo.pdf");
  });
});

describe("ZipWriter", () => {
  it("writes a readable archive with UTF-8 names (deflated and stored entries)", () => {
    const chunks: Uint8Array[] = [];
    const zip = new ZipWriter((c) => chunks.push(Buffer.from(c)), new Date("2026-12-05T10:00:00Z"));
    zip.add("data/a.csv", "x".repeat(1000));
    zip.add("files/ñandú.bin", new Uint8Array([1, 2, 3]));
    zip.finish();
    const buf = Buffer.concat(chunks);
    expect(buf.length).toBe(zip.size);
    const entries = readZip(buf);
    expect(entries.get("data/a.csv")?.toString()).toBe("x".repeat(1000));
    expect([...(entries.get("files/ñandú.bin") ?? [])]).toEqual([1, 2, 3]);
  });

  it("rejects duplicate and unsafe entries", () => {
    const zip = new ZipWriter(() => {});
    zip.add("a", "1");
    expect(() => zip.add("a", "2")).toThrow(/duplicate/);
    expect(() => zip.add("../x", "2")).toThrow(/unsafe/);
    expect(() => zip.add("/x", "2")).toThrow(/unsafe/);
  });

  it("crc32 matches the standard check value", () => {
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
  });
});

describe("safety checks", () => {
  const repo = resolve("/work/repo");

  it("requires a new .zip outside the repository", () => {
    expect(exportOutError(undefined, repo, false)).toMatch(/required/);
    expect(exportOutError("/tmp/a.tar", repo, false)).toMatch(/\.zip/);
    expect(exportOutError(join(repo, "out/a.zip"), repo, false)).toMatch(/outside/);
    expect(exportOutError(resolve("/tmp/a.zip"), repo, true)).toMatch(/exists/);
    expect(exportOutError(resolve("/tmp/a.zip"), repo, false)).toBeNull();
    expect(exportOutError(resolve("/work/repo-exports/a.zip"), repo, false)).toBeNull();
  });

  const org = { id: "o1", slug: "acme", name: "Acme SA" };
  it("demands slug and exact name, an operator label and a reason code", () => {
    const base = {
      org,
      confirmSlug: "acme",
      confirmName: "Acme SA",
      operator: "ops",
      reason: "contract_end",
    };
    expect(deleteConfirmError(base)).toBeNull();
    expect(deleteConfirmError({ ...base, confirmSlug: "acm" })).toMatch(/slug/);
    expect(deleteConfirmError({ ...base, confirmSlug: undefined })).toMatch(/slug/);
    expect(deleteConfirmError({ ...base, confirmName: "acme sa" })).toMatch(/name/);
    expect(deleteConfirmError({ ...base, operator: undefined })).toMatch(/operator/);
    expect(deleteConfirmError({ ...base, operator: "ops@huma.com" })).toMatch(/operator/);
    expect(deleteConfirmError({ ...base, reason: "End!" })).toMatch(/reason/);
  });

  it("orphan users are members with no other organization", () => {
    expect(
      orphanUsers(
        ["u1", "u2", "u2", "u3"],
        [
          { user_id: "u1", organization_id: "o1" },
          { user_id: "u2", organization_id: "o1" },
          { user_id: "u2", organization_id: "o2" },
          { user_id: "u3", organization_id: "o1" },
        ],
        "o1",
      ),
    ).toEqual(["u1", "u3"]);
  });

  it("portal-only users are orphans unless they belong elsewhere (B14)", () => {
    expect(
      orphanUsers(["p1", "p2", "p3", "p4"], [{ user_id: "p2", organization_id: "o2" }], "o1", [
        { user_id: "p1", organization_id: "o1", revoked_at: null },
        { user_id: "p3", organization_id: "o2", revoked_at: null },
        { user_id: "p4", organization_id: "o2", revoked_at: "2026-01-01T00:00:00Z" },
      ]),
    ).toEqual(["p1", "p4"]);
  });
});

describe("mail tables read through the RPC", () => {
  it("viaRpc tables are exactly the allowlist of public.org_export_email_rows", () => {
    const sql = readFileSync(
      resolve(__dirname, "../supabase/migrations/20261216000000_org_deletion.sql"),
      "utf8",
    );
    const body = sql.slice(sql.indexOf("function public.org_export_email_rows"));
    const allowed = [...body.matchAll(/when '([a-z_]+)' then/g)].map((m) => m[1]).sort();
    const viaRpc = EXPORT_TABLES.filter((t) => t.viaRpc)
      .map((t) => t.table)
      .sort();
    expect(viaRpc).toEqual(allowed);
  });
});
