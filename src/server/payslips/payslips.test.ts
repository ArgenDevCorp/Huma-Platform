import { deflateSync } from "fflate";
import { describe, expect, it, vi } from "vitest";
import type { PayslipCandidate } from "@/lib/payslips/types";

vi.mock("@tanstack/react-start/server", () => ({ setResponseStatus: vi.fn() }));

const { decideMatch } = await import("./match");
const { hasActiveContent } = await import("./pdf-guard");
const { payslipDownloadName, safeSourceName } = await import("./upload");
const { itemLinks, recipientLinks } = await import("./dispatch");
const { mapPayslipDbError, requirePayslipsEnabled } = await import("./errors");

const enc = (s: string) => new TextEncoder().encode(s);

const cand = (id: string, over: Partial<PayslipCandidate> = {}): PayslipCandidate => ({
  employeeId: id,
  fullName: `Person ${id}`,
  fileNumber: 1,
  departmentName: null,
  stage: "active",
  contractType: "full_time",
  hasEmail: true,
  eligible: true,
  exitDate: null,
  ...over,
});

describe("decideMatch", () => {
  const base = { cuil: "20123456786", fileNumber: null, fileNumberCandidates: [] };

  it("no_identifier", () => {
    expect(
      decideMatch({ cuil: null, fileNumber: null, cuilCandidates: [], fileNumberCandidates: [] }),
    ).toMatchObject({ status: "unassigned", reason: "no_identifier" });
  });

  it("not_found", () => {
    expect(decideMatch({ ...base, cuilCandidates: [] })).toMatchObject({
      status: "unassigned",
      reason: "not_found",
    });
  });

  it("multiple_candidates", () => {
    expect(
      decideMatch({
        ...base,
        cuilCandidates: [
          { candidate: cand("a"), method: "cuil_confirmed" },
          { candidate: cand("b"), method: "cuil_dni" },
        ],
      }),
    ).toMatchObject({ status: "ambiguous", reason: "multiple_candidates" });
  });

  it("cuil_mismatch", () => {
    expect(
      decideMatch({ ...base, cuilCandidates: [{ candidate: cand("a"), method: "mismatch" }] }),
    ).toMatchObject({ status: "ambiguous", reason: "cuil_mismatch" });
  });

  it("conflict between CUIL and file number", () => {
    expect(
      decideMatch({
        ...base,
        fileNumber: 7,
        cuilCandidates: [{ candidate: cand("a"), method: "cuil_confirmed" }],
        fileNumberCandidates: [cand("b")],
      }),
    ).toMatchObject({ status: "ambiguous", reason: "conflict" });
  });

  it("not_eligible and no_email", () => {
    expect(
      decideMatch({
        ...base,
        cuilCandidates: [{ candidate: cand("a", { eligible: false }), method: "cuil_confirmed" }],
      }),
    ).toMatchObject({ status: "unassigned", reason: "not_eligible" });
    expect(
      decideMatch({
        ...base,
        cuilCandidates: [{ candidate: cand("a", { hasEmail: false }), method: "cuil_confirmed" }],
      }),
    ).toMatchObject({ status: "unassigned", reason: "no_email" });
  });

  it("matches with warnings", () => {
    const d = decideMatch({
      ...base,
      cuilCandidates: [
        {
          candidate: cand("a", { stage: "exited", contractType: "contractor" }),
          method: "cuil_dni",
        },
      ],
    });
    expect(d).toMatchObject({ status: "matched", method: "cuil_dni" });
    if (d.status === "matched") {
      expect(d.warnings).toEqual(["cuil_unconfirmed", "exited", "contractor"]);
    }
  });

  it("matches by file number alone", () => {
    expect(
      decideMatch({
        cuil: null,
        fileNumber: 7,
        cuilCandidates: [],
        fileNumberCandidates: [cand("b")],
      }),
    ).toMatchObject({ status: "matched", method: "file_number" });
  });
});

describe("pdf-guard (decision 46)", () => {
  it("rejects /JavaScript in a dictionary", () => {
    const pdf = enc(
      "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>\nendobj\n%%EOF",
    );
    expect(hasActiveContent(pdf)).toBe(true);
  });

  it("accepts /JS inside a compressed stream", () => {
    const body = deflateSync(enc("BT /F1 12 Tf (x) Tj ET /JS /JavaScript"));
    const head = enc(
      `%PDF-1.4\n4 0 obj\n<< /Length ${body.length} /Filter /FlateDecode >>\nstream\n`,
    );
    const tail = enc("\nendstream\nendobj\n%%EOF");
    const pdf = new Uint8Array([...head, ...body, ...tail]);
    expect(hasActiveContent(pdf)).toBe(false);
  });

  it("needs a whole name (/JSX is not /JS)", () => {
    expect(hasActiveContent(enc("<< /JSX 1 >>"))).toBe(false);
    expect(hasActiveContent(enc("<< /Launch<<>> >>"))).toBe(true);
    expect(hasActiveContent(enc("<< /EmbeddedFile 3 0 R >>"))).toBe(true);
  });

  it("decodes #xx escapes in names (/J#61vaScript is /JavaScript)", () => {
    expect(
      hasActiveContent(enc("<< /OpenAction << /S /J#61vaScript /J#53 (app.alert(1)) >> >>")),
    ).toBe(true);
    expect(hasActiveContent(enc("<< /S /#4Caunch /F (calc.exe) >>"))).toBe(true);
    expect(hasActiveContent(enc("<< /Type /Annot /Name /A#42C >>"))).toBe(false);
  });
});

describe("upload naming (decisions 17 and 44)", () => {
  it("builds the server download name", () => {
    expect(payslipDownloadName("2026-11-01", "monthly", 42, "es")).toBe(
      "recibo-2026-11-mensual-42.pdf",
    );
    expect(payslipDownloadName("2026-12-01", "sac", null, "en")).toBe("payslip-2026-12-sac.pdf");
  });

  it("masks digit runs in source names", () => {
    expect(safeSourceName("20123456786 PEREZ JUAN.pdf")).toBe("••••••••786 PEREZ JUAN.pdf");
    expect(safeSourceName("")).toBeNull();
    expect(safeSourceName("a".repeat(400))).toHaveLength(150);
  });
});

describe("dispatch links", () => {
  it("derives one link per item / recipient", async () => {
    let n = 0;
    const factory = async () => ({ nonce: `n${++n}`, tokenHash: `h${n}` });
    expect(await itemLinks(["a", "b"], factory)).toEqual([
      { itemId: "a", tokenNonce: "n1", tokenHash: "h1" },
      { itemId: "b", tokenNonce: "n2", tokenHash: "h2" },
    ]);
    expect(await recipientLinks(["r"], factory)).toEqual([
      { recipientId: "r", tokenNonce: "n3", tokenHash: "h3" },
    ]);
  });
});

describe("errors", () => {
  it("maps database errors to stable codes", () => {
    expect(mapPayslipDbError({ code: "42501", message: "x" })).toBe("forbidden");
    expect(mapPayslipDbError({ code: "P0001", message: "duplicate_item" })).toBe("duplicate_item");
    expect(mapPayslipDbError({ code: "P0001", message: "link_expired" })).toBe("link_expired");
    expect(mapPayslipDbError({ code: "P0001", message: "batch_closed" })).toBe("batch_closed");
    expect(mapPayslipDbError({ code: "22023", message: "invalid" })).toBe("invalid");
    expect(mapPayslipDbError({ code: "P0002", message: "not_found" })).toBe("not_found");
  });

  it("answers feature_disabled when the switch is off (decision 56)", () => {
    expect(() => requirePayslipsEnabled(false)).toThrow("feature_disabled");
    expect(() => requirePayslipsEnabled(true)).not.toThrow();
  });
});
