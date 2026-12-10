import { describe, expect, it } from "vitest";
import { parseAbsencesSearch } from "./search";

const id = "8b5f4a52-1c3e-4d6f-9a7b-2c4d6e8f0a1b";

describe("parseAbsencesSearch", () => {
  it("keeps a known tab and leaves the default out", () => {
    expect(parseAbsencesSearch({ tab: "requests" })).toEqual({ tab: "requests" });
    expect(parseAbsencesSearch({ tab: "balances" })).toEqual({ tab: "balances" });
    expect(parseAbsencesSearch({ tab: "list" })).toEqual({});
    expect(parseAbsencesSearch({ tab: "nope" })).toEqual({});
  });
  it("opens a request only on the requests tab and only with a valid id", () => {
    expect(parseAbsencesSearch({ tab: "requests", request: id })).toEqual({
      tab: "requests",
      request: id,
    });
    expect(parseAbsencesSearch({ tab: "requests", request: "x" })).toEqual({ tab: "requests" });
    expect(parseAbsencesSearch({ request: id })).toEqual({});
  });
});
