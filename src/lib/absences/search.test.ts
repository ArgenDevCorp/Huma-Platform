import { describe, expect, it } from "vitest";
import { parseAbsencesSearch, withRequest } from "./search";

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

describe("withRequest", () => {
  const other = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
  it("opens a request on the requests tab", () => {
    expect(withRequest({ tab: "requests" }, id)).toEqual({ tab: "requests", request: id });
    expect(withRequest({}, id)).toEqual({ tab: "requests", request: id });
  });
  it("switches to another request", () => {
    expect(withRequest({ tab: "requests", request: id }, other)).toEqual({
      tab: "requests",
      request: other,
    });
  });
  it("closing drops the request and keeps the tab", () => {
    const closed = withRequest({ tab: "requests", request: id }, undefined);
    expect(closed).toEqual({ tab: "requests" });
    expect(closed.request).toBeUndefined();
  });
  it("round-trips through the parser", () => {
    expect(parseAbsencesSearch(withRequest({ tab: "requests" }, id))).toEqual({
      tab: "requests",
      request: id,
    });
    expect(parseAbsencesSearch(withRequest({ tab: "requests", request: id }, undefined))).toEqual({
      tab: "requests",
    });
  });
});
