import { describe, expect, it } from "vitest";
import { csvCell, neutralizeCsv, toCsv } from "./csv";

describe("csvCell", () => {
  it("neutralizes formula starts", () => {
    for (const v of ["=1+1", "+cmd", "-2+3", "@SUM(A1)", "\tx", "\rx"]) {
      expect(neutralizeCsv(v)).toBe(`'${v}`);
    }
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
  });

  it("keeps plain numbers and ordinary text", () => {
    expect(csvCell(-3)).toBe('"-3"');
    expect(csvCell("-1,5%")).toBe('"-1,5%"');
    expect(csvCell("-12.25")).toBe('"-12.25"');
    expect(csvCell("Ana, López")).toBe('"Ana, López"');
    expect(csvCell(null)).toBe('""');
    expect(csvCell(undefined)).toBe('""');
  });

  it("joins rows with CRLF", () => {
    expect(toCsv([["a", 1], ["=b"]])).toBe('"a","1"\r\n"\'=b"');
  });
});
