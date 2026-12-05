import { describe, expect, it } from "vitest";
import { encodeInstream, parseClamdReply, tokenMatches } from "./clamd";

describe("clamd INSTREAM", () => {
  it("frames chunks with big-endian lengths and a zero terminator", () => {
    const out = encodeInstream(new Uint8Array([1, 2, 3, 4, 5]), 2);
    const head = new TextDecoder().decode(out.subarray(0, 10));
    expect(head).toBe("zINSTREAM\0");
    expect(Array.from(out.subarray(10))).toEqual([
      0, 0, 0, 2, 1, 2, 0, 0, 0, 2, 3, 4, 0, 0, 0, 1, 5, 0, 0, 0, 0,
    ]);
  });

  it("parses clean, infected and error replies", () => {
    expect(parseClamdReply("stream: OK\0")).toEqual({ status: "clean" });
    expect(parseClamdReply("stream: Win.Test.EICAR_HDB-1 FOUND\0")).toEqual({
      status: "infected",
      signature: "Win.Test.EICAR_HDB-1",
    });
    expect(parseClamdReply("INSTREAM size limit exceeded. ERROR\0").status).toBe("error");
    expect(parseClamdReply("").status).toBe("error");
  });

  it("checks the bearer token", () => {
    expect(tokenMatches("Bearer abc", "abc")).toBe(true);
    expect(tokenMatches("Bearer abd", "abc")).toBe(false);
    expect(tokenMatches("Bearer ab", "abc")).toBe(false);
    expect(tokenMatches("abc", "abc")).toBe(false);
    expect(tokenMatches(null, "abc")).toBe(false);
  });
});
