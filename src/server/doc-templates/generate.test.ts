import { describe, expect, it, vi } from "vitest";
import { APP_MODULES, type ModuleAccess } from "@/lib/people/types";
import { DEFAULT_PAGE_SETTINGS } from "@/lib/doc-templates/types";
import type { PeopleContext } from "../people/context";
import type { EmployeeRecord } from "./data";
import { mapDocDbError } from "./errors";
import {
  generateDocument,
  precheckGeneration,
  previewPdf,
  runGenerationChunk,
  type GenDeps,
} from "./generate";

type Raw = Record<string, unknown>;

const ORG = "10000000-0000-0000-0000-000000000001";
const TPL = "20000000-0000-0000-0000-000000000001";
const VER = "30000000-0000-0000-0000-000000000001";
const EMP = "40000000-0000-0000-0000-000000000001";
const JOB = "50000000-0000-0000-0000-000000000001";
const REQ = "60000000-0000-0000-0000-000000000001";

function access(over: Partial<ModuleAccess> = {}): ModuleAccess {
  return {
    ...(Object.fromEntries(APP_MODULES.map((m) => [m, "none"])) as ModuleAccess),
    ...over,
  };
}
const FULL = access({ documents: "edit", records: "edit", templates: "edit" });

function fakeDb(tables: Record<string, Raw[]>, rpcs: Record<string, (a: Raw) => unknown> = {}) {
  const calls = {
    selects: [] as { table: string; cols: string }[],
    rpcs: [] as { fn: string; args: Raw }[],
  };
  const from = (table: string) => {
    const b: Record<string, unknown> = {};
    const self = () => b;
    b.select = (cols: string) => {
      calls.selects.push({ table, cols });
      return b;
    };
    for (const m of ["eq", "in", "is", "order", "limit", "returns"]) b[m] = self;
    b.maybeSingle = async () => ({ data: (tables[table] ?? [])[0] ?? null, error: null });
    b.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
      Promise.resolve({ data: tables[table] ?? [], error: null }).then(res, rej);
    return b;
  };
  const rpc = async (fn: string, args: Raw) => {
    calls.rpcs.push({ fn, args });
    const r = rpcs[fn]?.(args);
    return (r as { data: unknown; error: unknown } | undefined) ?? { data: null, error: null };
  };
  return { db: { from, rpc }, calls };
}

function tables(opts: { sensitive?: boolean; body?: string; published?: boolean } = {}) {
  return {
    document_template_versions: [
      {
        id: VER,
        template_id: TPL,
        version_no: opts.published === false ? null : 1,
        revision: 1,
        settings: DEFAULT_PAGE_SETTINGS,
        custom_fields: [],
        uses_sensitive: Boolean(opts.sensitive),
        published_at: opts.published === false ? null : "2026-12-01T00:00:00Z",
        published_by: null,
      },
    ],
    document_template_contents: [
      {
        version_id: VER,
        locale: "es",
        title: "Constancia – {{nombre}}",
        body: opts.body ?? "<p>Hola {{nombre}} {{puesto}}</p>",
      },
    ],
    document_templates: [
      { id: TPL, name: "Constancia", archived_at: null, current_version_id: VER },
    ],
  } satisfies Record<string, Raw[]>;
}

function record(
  over: Partial<EmployeeRecord["data"]> = {},
  extra: Partial<EmployeeRecord> = {},
): EmployeeRecord {
  return {
    id: EMP,
    stage: "active",
    hasEmail: true,
    decryptErrors: [],
    data: {
      firstName: "Ana",
      lastName: "García",
      fullName: "Ana García",
      fileNumber: 7,
      position: "Analista",
      department: "Personas",
      location: null,
      modality: "hybrid",
      contractType: "employee",
      workSchedule: "full_time",
      hireDate: "2024-01-01",
      exitDate: null,
      managerName: null,
      workEmail: "ana@x.com",
      birthDate: null,
      personalEmail: null,
      ...over,
    },
    ...extra,
  };
}

function deps(over: Partial<GenDeps> = {}, rec: EmployeeRecord | null = record()) {
  const d: GenDeps = {
    render: vi.fn(async () => ({
      bytes: new Uint8Array([37, 80, 68, 70]),
      pages: 1,
      warnings: [],
    })),
    upload: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    sendSoon: vi.fn(async () => {}),
    newLink: vi.fn(async () => ({ nonce: "n".repeat(22), tokenHash: "h".repeat(64) })),
    loadEmployees: vi.fn(async (_ctx, ids: readonly string[]) => {
      const m = new Map<string, EmployeeRecord>();
      if (rec) for (const id of ids) m.set(id, { ...rec, id });
      return m;
    }),
    loadOrg: vi.fn(async () => ({
      displayName: "Uno",
      legalName: "Uno SA",
      taxId: null,
      logoPath: null,
    })),
    loadLogo: vi.fn(async () => ({ logo: null, warning: null })),
    blocks: vi.fn(async () => ({})),
    rateLimit: vi.fn(async () => true),
    auditDecrypt: vi.fn(async () => {}),
    ...over,
  };
  return d;
}

function ctx(db: unknown, a: ModuleAccess = FULL): PeopleContext {
  return {
    db: db as PeopleContext["db"],
    userId: "u1",
    orgId: ORG,
    role: "member",
    timezone: "America/Argentina/Buenos_Aires",
    ip: null,
    access: a,
  };
}

const base = { requestId: REQ, versionId: VER, locale: "es" as const, employeeId: EMP };

describe("generateDocument", () => {
  it("missing values block unless allowBlank", async () => {
    const { db } = fakeDb(tables());
    const d = deps({}, record({ position: null }));
    await expect(generateDocument(ctx(db), { ...base, mode: "save" }, d)).rejects.toMatchObject({
      code: "missing_values",
      detail: ["puesto"],
    });
    const { db: db2 } = fakeDb(tables());
    const ok = await generateDocument(ctx(db2), { ...base, mode: "save", allowBlank: true }, d);
    expect(ok.alreadyDone).toBe(false);
    expect(d.render).toHaveBeenCalledTimes(1);
  });

  it("decrypt_failed blocks even with allowBlank", async () => {
    const { db } = fakeDb(tables({ sensitive: true, body: "<p>{{cuil}}</p>" }));
    const d = deps({}, record({}, { decryptErrors: ["cuil"] }));
    await expect(
      generateDocument(ctx(db), { ...base, mode: "save", allowBlank: true }, d),
    ).rejects.toMatchObject({ code: "decrypt_failed" });
    expect(d.upload).not.toHaveBeenCalled();
  });

  it("sensitive version without records:edit → forbidden before reading data", async () => {
    const { db } = fakeDb(tables({ sensitive: true, body: "<p>{{cuil}}</p>" }));
    const d = deps();
    const a = access({ documents: "edit", records: "view" });
    await expect(
      generateDocument(ctx(db, a), { ...base, mode: "sign", sign: { expiresInDays: 30 } }, d),
    ).rejects.toMatchObject({ code: "forbidden" });
    expect(d.loadEmployees).not.toHaveBeenCalled();
  });

  it("sensitive: field values and missing data are checked before decrypting", async () => {
    const t = tables({ sensitive: true, body: "<p>{{cuil}} {{campo_monto}}</p>" });
    (t.document_template_versions[0] as Raw).custom_fields = [
      { key: "campo_monto", label: "Monto", type: "number", required: true },
    ];
    const { db } = fakeDb(t);
    const d = deps({}, record({ cuil: "20123456786" }));
    await expect(
      generateDocument(ctx(db), { ...base, mode: "save", values: { campo_monto: "abc" } }, d),
    ).rejects.toMatchObject({ code: "invalid" });
    expect(vi.mocked(d.loadEmployees).mock.calls.map((c) => c[2].sensitive)).toEqual(["presence"]);
    const { db: db2 } = fakeDb(t);
    const d2 = deps({}, record({ cuil: null }));
    await expect(
      generateDocument(ctx(db2), { ...base, mode: "save", values: { campo_monto: "1" } }, d2),
    ).rejects.toMatchObject({ code: "missing_values", detail: ["cuil"] });
    expect(vi.mocked(d2.loadEmployees).mock.calls.map((c) => c[2].sensitive)).toEqual(["presence"]);
    expect(d2.auditDecrypt).not.toHaveBeenCalled();
  });

  it("sensitive: a decryption that does not reach document.generated is audited", async () => {
    const t = tables({ sensitive: true, body: "<p>{{cuil}}</p>" });
    const { db } = fakeDb(t, {
      register_generated_document: () => ({
        data: null,
        error: { code: "P0001", message: "rate_limited" },
      }),
    });
    const d = deps({}, record({ cuil: "20123456786" }, { decrypted: true }));
    await expect(generateDocument(ctx(db), { ...base, mode: "save" }, d)).rejects.toMatchObject({
      code: "rate_limited",
    });
    expect(vi.mocked(d.loadEmployees).mock.calls.map((c) => c[2].sensitive)).toEqual([
      "presence",
      "decrypt",
    ]);
    expect(d.auditDecrypt).toHaveBeenCalledWith(expect.anything(), EMP, {
      versionId: VER,
      mode: "save",
      outcome: "rate_limited",
    });
    // Success: document.generated (written by the RPC) is the audit event.
    const { db: db2 } = fakeDb(t);
    const d2 = deps({}, record({ cuil: "20123456786" }, { decrypted: true }));
    await generateDocument(ctx(db2), { ...base, mode: "save" }, d2);
    expect(d2.auditDecrypt).not.toHaveBeenCalled();
  });

  it("sensitive: an employee missing from the decrypt load is never rendered", async () => {
    const { db } = fakeDb(tables({ sensitive: true, body: "<p>{{cuil}}</p>" }));
    const d = deps();
    vi.mocked(d.loadEmployees)
      .mockImplementationOnce(async () => new Map([[EMP, record({ cuil: "00000000000" })]]))
      .mockImplementationOnce(async () => new Map());
    await expect(generateDocument(ctx(db), { ...base, mode: "save" }, d)).rejects.toMatchObject({
      code: "not_found",
    });
    expect(d.render).not.toHaveBeenCalled();
    expect(d.upload).not.toHaveBeenCalled();
  });

  it("documents:edit without records:view → forbidden (the AND)", async () => {
    const { db } = fakeDb(tables());
    const d = deps();
    await expect(
      generateDocument(
        ctx(db, access({ documents: "edit" })),
        { ...base, mode: "sign", sign: { expiresInDays: 30 } },
        d,
      ),
    ).rejects.toMatchObject({ code: "forbidden" });
  });

  it("save mode needs records:edit or payroll:edit", async () => {
    const { db } = fakeDb(tables());
    const a = access({ documents: "edit", records: "view" });
    await expect(
      generateDocument(ctx(db, a), { ...base, mode: "save" }, deps()),
    ).rejects.toMatchObject({
      code: "forbidden",
    });
    const { db: db2 } = fakeDb(tables());
    const ok = await generateDocument(
      ctx(db2, { ...a, payroll: "edit" }),
      { ...base, mode: "save" },
      deps(),
    );
    expect(ok.id).toBe(REQ);
  });

  it("already_done removes the uploaded object and answers alreadyDone", async () => {
    const { db } = fakeDb(tables(), {
      register_generated_document: () => ({
        data: null,
        error: { code: "P0001", message: "already_done" },
      }),
    });
    const d = deps();
    const res = await generateDocument(ctx(db), { ...base, mode: "save" }, d);
    expect(res.alreadyDone).toBe(true);
    expect(d.remove).toHaveBeenCalledTimes(1);
  });

  it("sign mode sends the mail now once and passes the sign options", async () => {
    const { db, calls } = fakeDb(tables(), {
      send_generated_document_for_signature: () => ({
        data: { documentId: "d1", recipientId: "r1", outboxIds: ["o1"] },
        error: null,
      }),
    });
    const d = deps();
    const res = await generateDocument(
      ctx(db),
      { ...base, mode: "sign", sign: { expiresInDays: 30 } },
      d,
    );
    expect(res.documentId).toBe("d1");
    expect(d.sendSoon).toHaveBeenCalledTimes(1);
    const call = calls.rpcs.find((c) => c.fn === "send_generated_document_for_signature")!;
    expect(call.args.p_sign).toEqual({ expiresInDays: 30 });
    expect(call.args.p_variables).toEqual(["nombre", "puesto"]);
    // The title only carries basic variables; values never go to the RPC otherwise.
    expect(call.args.p_title).toBe("Constancia – Ana");
  });

  it("field values never reach the RPC arguments", async () => {
    const t = tables({ body: "<p>{{campo_monto}}</p>" });
    (t.document_template_versions[0] as Raw).custom_fields = [
      { key: "campo_monto", label: "Monto", type: "money", required: true, currency: "ARS" },
    ];
    const { db, calls } = fakeDb(t);
    await generateDocument(
      ctx(db),
      { ...base, mode: "save", values: { campo_monto: "123456,78" } },
      deps(),
    );
    const call = calls.rpcs.find((c) => c.fn === "register_generated_document")!;
    expect(JSON.stringify(call.args)).not.toContain("123");
  });
});

describe("runGenerationChunk", () => {
  function jobTables(items: Raw[]) {
    return {
      ...tables(),
      document_generation_jobs: [
        {
          id: JOB,
          template_id: TPL,
          version_id: VER,
          locale: "es",
          mode: "sign",
          status: "open",
          total: items.length,
          created_at: new Date().toISOString(),
        },
      ],
      document_generation_items: items,
      employees: [],
    };
  }
  const item = (n: number, status = "pending") => ({
    id: `70000000-0000-0000-0000-00000000000${n}`,
    employee_id: `40000000-0000-0000-0000-00000000000${n}`,
    status,
    error_code: null,
    attempts: 0,
  });

  it("an RPC failure removes the object and marks the item; no sendSoon in batches", async () => {
    const { db, calls } = fakeDb(jobTables([item(1), item(2)]), {
      send_generated_document_for_signature: (a) =>
        a.p_employee === "40000000-0000-0000-0000-000000000002"
          ? { data: null, error: { code: "P0001", message: "recipient_without_email" } }
          : { data: { documentId: "d", outboxIds: ["o"] }, error: null },
    });
    const d = deps();
    const res = await runGenerationChunk(
      ctx(db),
      { jobId: JOB, items: [{ itemId: item(1).id }, { itemId: item(2).id }] },
      d,
    );
    expect(res.items.map((i) => i.status)).toEqual(["sent", "failed"]);
    expect(res.items[1].errorCode).toBe("recipient_without_email");
    expect(d.remove).toHaveBeenCalledTimes(1);
    expect(d.sendSoon).not.toHaveBeenCalled();
    const mark = calls.rpcs.find((c) => c.fn === "mark_generation_item_failed")!;
    expect(mark.args.p_code).toBe("recipient_without_email");
    // Item calls never carry sign options: they come from the job.
    expect(
      calls.rpcs.find((c) => c.fn === "send_generated_document_for_signature")!.args.p_sign,
    ).toBeNull();
  });

  it("respects the time budget (the rest stays pending)", async () => {
    const { db } = fakeDb(jobTables([item(1), item(2), item(3)]), {
      send_generated_document_for_signature: () => ({
        data: { documentId: "d", outboxIds: [] },
        error: null,
      }),
    });
    let t = 0;
    const res = await runGenerationChunk(
      ctx(db),
      { jobId: JOB, items: [1, 2, 3].map((n) => ({ itemId: item(n).id })) },
      deps({
        render: vi.fn(async () => {
          t += 30_000;
          return { bytes: new Uint8Array([1]), pages: 1, warnings: [] };
        }),
      }),
      () => t,
    );
    expect(res.items.map((i) => i.status)).toEqual(["sent", "pending", "pending"]);
  });

  it("a job cancelled meanwhile reports skipped items, never generated/sent", async () => {
    const t = jobTables([item(1), item(2), item(3)]);
    const { db, calls } = fakeDb(t, {
      send_generated_document_for_signature: () => {
        // Another tab cancels the job while this chunk runs.
        t.document_generation_jobs[0].status = "cancelled";
        t.document_generation_items = [item(1, "skipped"), item(2, "skipped"), item(3, "skipped")];
        return { data: null, error: { code: "P0001", message: "job_closed" } };
      },
    });
    const d = deps();
    const res = await runGenerationChunk(
      ctx(db),
      { jobId: JOB, items: [1, 2, 3].map((n) => ({ itemId: item(n).id })) },
      d,
    );
    expect(res.items.map((i) => i.status)).toEqual(["skipped", "skipped", "skipped"]);
    expect(d.render).toHaveBeenCalledTimes(1);
    expect(calls.rpcs.some((c) => c.fn === "mark_generation_item_failed")).toBe(false);
  });

  it("item_not_pending (failed elsewhere) reports the item's real state", async () => {
    const t = jobTables([item(1)]);
    const { db } = fakeDb(t, {
      send_generated_document_for_signature: () => {
        t.document_generation_items = [{ ...item(1, "failed"), error_code: "layout_failed" }];
        return { data: null, error: { code: "P0001", message: "item_not_pending" } };
      },
    });
    const res = await runGenerationChunk(
      ctx(db),
      { jobId: JOB, items: [{ itemId: item(1).id }] },
      deps(),
    );
    expect(res.items[0]).toMatchObject({ status: "failed", errorCode: "layout_failed" });
  });

  it("already_done reads the item instead of assuming generated/sent", async () => {
    const t = jobTables([item(1)]);
    const { db } = fakeDb(t, {
      send_generated_document_for_signature: () => {
        t.document_generation_items = [item(1, "sent")];
        return { data: null, error: { code: "P0001", message: "already_done" } };
      },
    });
    const res = await runGenerationChunk(
      ctx(db),
      { jobId: JOB, items: [{ itemId: item(1).id }] },
      deps(),
    );
    expect(res.items[0]).toMatchObject({ status: "sent", errorCode: null });
  });

  it("sensitive chunk: only items that are generated get decrypted", async () => {
    const t = {
      ...jobTables([item(1), item(2), item(3)]),
      ...tables({ sensitive: true, body: "<p>{{cuil}}</p>" }),
    };
    const { db } = fakeDb(t, {
      send_generated_document_for_signature: () => ({
        data: { documentId: "d", outboxIds: [] },
        error: null,
      }),
    });
    let now = 0;
    const d = deps(
      {
        render: vi.fn(async () => {
          now += 30_000;
          return { bytes: new Uint8Array([1]), pages: 1, warnings: [] };
        }),
      },
      record({ cuil: "20123456786" }),
    );
    const res = await runGenerationChunk(
      ctx(db),
      { jobId: JOB, items: [1, 2, 3].map((n) => ({ itemId: item(n).id })) },
      d,
      () => now,
    );
    expect(res.items.map((i) => i.status)).toEqual(["sent", "pending", "pending"]);
    const modes = vi.mocked(d.loadEmployees).mock.calls.map((c) => [c[1], c[2].sensitive]);
    expect(modes).toEqual([
      [[item(1).employee_id, item(2).employee_id, item(3).employee_id], "presence"],
      [[item(1).employee_id], "decrypt"],
    ]);
  });

  it("items that are not pending are reported, not regenerated", async () => {
    const { db } = fakeDb(jobTables([item(1, "sent")]));
    const d = deps();
    const res = await runGenerationChunk(
      ctx(db),
      { jobId: JOB, items: [{ itemId: item(1).id }] },
      d,
    );
    expect(res.items[0].status).toBe("sent");
    expect(d.render).not.toHaveBeenCalled();
  });
});

describe("precheck", () => {
  it("reports missing keys and exited, never values, without decrypting", async () => {
    const { db } = fakeDb(tables({ sensitive: true, body: "<p>{{cuil}} {{puesto}}</p>" }));
    const d = deps({}, record({ position: null, cuil: null }, { stage: "exited" }));
    const res = await precheckGeneration(
      ctx(db),
      { versionId: VER, locale: "es", mode: "save", employeeIds: [EMP] },
      d,
    );
    expect(res.rows[0]).toMatchObject({ missing: ["cuil", "puesto"], exited: true });
    expect(vi.mocked(d.loadEmployees).mock.calls[0][2]).toEqual({
      personal: false,
      sensitive: "presence",
    });
  });
});

describe("precheck values", () => {
  it("merges per-person values over the shared ones, like the batch run", async () => {
    const t = tables({ body: "<p>{{campo_monto}} {{campo_equipo}}</p>" });
    t.document_template_versions[0].custom_fields = [
      { key: "campo_monto", label: "Monto", type: "text", required: true },
      { key: "campo_equipo", label: "Equipo", type: "text", required: true },
    ] as never;
    const { db } = fakeDb(t);
    const res = await precheckGeneration(
      ctx(db),
      {
        versionId: VER,
        locale: "es",
        mode: "save",
        employeeIds: [EMP],
        shared: { campo_equipo: "Notebook" },
        values: { [EMP]: { campo_monto: "100" } },
      },
      deps(),
    );
    expect(res.rows[0].missing).toEqual([]);
  });
});

describe("previewPdf", () => {
  it("without permission → forbidden", async () => {
    const { db } = fakeDb(tables());
    await expect(
      previewPdf(ctx(db, access({ documents: "view" })), { locale: "es", versionId: VER }, deps()),
    ).rejects.toMatchObject({ code: "forbidden" });
  });

  it("real data with unsaved content → invalid", async () => {
    const { db } = fakeDb(tables());
    await expect(
      previewPdf(
        ctx(db),
        {
          locale: "es",
          employeeId: EMP,
          draft: {
            settings: DEFAULT_PAGE_SETTINGS,
            customFields: [],
            contents: [{ locale: "es", title: "T", body: "<p>x</p>" }],
          },
        },
        deps(),
      ),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("real data is audited first (log_document_preview)", async () => {
    const { db, calls } = fakeDb(tables());
    const res = await previewPdf(
      ctx(db),
      { locale: "es", versionId: VER, employeeId: EMP },
      deps(),
    );
    expect(calls.rpcs[0].fn).toBe("log_document_preview");
    expect(res.base64).toBe("JVBERg==");
  });

  it("sample data with unsaved content uses sample values", async () => {
    const { db, calls } = fakeDb(tables());
    const d = deps();
    await previewPdf(
      ctx(db, access({ templates: "view" })),
      {
        locale: "es",
        draft: {
          settings: DEFAULT_PAGE_SETTINGS,
          customFields: [],
          contents: [{ locale: "es", title: "T {{nombre}}", body: "<p>{{nombre}}</p>" }],
        },
      },
      d,
    );
    expect(calls.rpcs).toHaveLength(0);
    expect(d.loadEmployees).not.toHaveBeenCalled();
  });
});

describe("mapDocDbError", () => {
  it("maps the RPC codes", () => {
    expect(mapDocDbError({ code: "P0001", message: "stale_revision" })).toBe("stale_revision");
    expect(mapDocDbError({ code: "22023", message: "restricted_variables_in_title" })).toBe(
      "restricted_variables_in_title",
    );
    expect(mapDocDbError({ code: "22023", message: "invalid draft" })).toBe("invalid");
    expect(mapDocDbError({ code: "42501", message: "x" })).toBe("forbidden");
    expect(mapDocDbError({ code: "P0001", message: "object_mismatch" })).toBe("failed");
    expect(
      mapDocDbError({
        code: "23505",
        message: 'duplicate key value violates unique constraint "generated_documents_pkey"',
      }),
    ).toBe("already_done");
    expect(
      mapDocDbError({ code: "23505", message: 'unique constraint "employee_files_pkey"' }),
    ).toBe("invalid");
  });
});
