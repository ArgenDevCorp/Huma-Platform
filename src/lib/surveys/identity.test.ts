import { describe, expect, it } from "vitest";
import {
  joinList,
  ANONYMOUS,
  answerCell,
  audienceTooSmall,
  DEFAULT_MIN_GROUP,
  launchIdentity,
  normalizeIdentityFields,
  parseIdentity,
  parseMinGroup,
} from "./identity";

describe("survey identity", () => {
  it("keeps known fields once, in canonical order", () => {
    expect(normalizeIdentityFields(["team", "email", "name", "team"])).toEqual(["name", "team"]);
    expect(normalizeIdentityFields("name")).toEqual([]);
  });

  it("reads anything malformed as anonymous", () => {
    expect(parseIdentity("identified", ["position"])).toEqual({
      mode: "identified",
      fields: ["position"],
    });
    expect(parseIdentity("identified", [])).toEqual(ANONYMOUS);
    expect(parseIdentity("other", ["name"])).toEqual(ANONYMOUS);
    expect(parseIdentity(undefined, undefined)).toEqual(ANONYMOUS);
  });

  it("only launches identified surveys when the flag allows it and a field was chosen", () => {
    const identified = { mode: "identified" as const, fields: ["team" as const, "name" as const] };
    expect(launchIdentity({ identifiedAvailable: false }, identified)).toEqual({
      identityMode: "anonymous",
      identityFields: [],
    });
    expect(launchIdentity(null, identified).identityMode).toBe("anonymous");
    expect(launchIdentity({ identifiedAvailable: true }, identified)).toEqual({
      identityMode: "identified",
      identityFields: ["name", "team"],
    });
    expect(
      launchIdentity({ identifiedAvailable: true }, { mode: "identified", fields: [] })
        .identityMode,
    ).toBe("anonymous");
    expect(
      launchIdentity({ identifiedAvailable: true }, { mode: "anonymous", fields: ["name"] }),
    ).toEqual({ identityMode: "anonymous", identityFields: [] });
  });

  it("falls back to the default minimum", () => {
    expect(parseMinGroup(3)).toBe(3);
    // Same value as private.survey_min_group() with survey_privacy_v2 on (20270207000000).
    expect(DEFAULT_MIN_GROUP).toBe(3);
    expect(parseMinGroup(5)).toBe(5);
    expect(parseMinGroup(2)).toBe(DEFAULT_MIN_GROUP);
    expect(parseMinGroup("x")).toBe(DEFAULT_MIN_GROUP);
    expect(parseMinGroup(undefined)).toBe(DEFAULT_MIN_GROUP);
  });

  it("compares the audience with the minimum", () => {
    expect(audienceTooSmall(4, 5)).toBe(true);
    expect(audienceTooSmall(3, 3)).toBe(false);
    expect(audienceTooSmall(2, 3)).toBe(true);
  });
});

describe("joinList", () => {
  it("joins fields as a readable list", () => {
    expect(joinList([], "es")).toBe("");
    expect(joinList(["nombre"], "es")).toBe("nombre");
    expect(joinList(["nombre", "puesto", "equipo"], "es")).toBe("nombre, puesto y equipo");
    expect(joinList(["name", "position"], "en")).toBe("name and position");
  });
});

describe("answerCell", () => {
  it("formats each question type and ignores malformed values", () => {
    expect(answerCell("scale", 4)).toEqual({ kind: "text", text: "4" });
    expect(answerCell("nps", 0)).toEqual({ kind: "text", text: "0" });
    expect(answerCell("yes_no", false)).toEqual({ kind: "no" });
    expect(answerCell("yes_no", true)).toEqual({ kind: "yes" });
    expect(answerCell("yes_no", "true")).toEqual({ kind: "none" });
    expect(answerCell("text", "  ")).toEqual({ kind: "none" });
    expect(answerCell("text", "Hola")).toEqual({ kind: "text", text: "Hola" });
    expect(answerCell("scale", undefined)).toEqual({ kind: "none" });
  });
});
