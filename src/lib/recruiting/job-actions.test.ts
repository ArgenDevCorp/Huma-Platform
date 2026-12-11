import { describe, expect, it } from "vitest";
import {
  editorStatusActions,
  emptyPipeline,
  jobLinkAction,
  jobOperations,
  operationStatus,
  staleQueriesAfterJobCommand,
} from "./job-actions";

describe("jobOperations", () => {
  it("offers open and discard for a draft (ATS-04)", () => {
    expect(jobOperations("draft", true)).toEqual(["open", "discard"]);
  });
  it("offers pause/close and open/close for open and paused vacancies", () => {
    expect(jobOperations("open", true)).toEqual(["pause", "close"]);
    expect(jobOperations("paused", true)).toEqual(["open", "close"]);
  });
  it("offers nothing for closed or archived vacancies or without edit", () => {
    expect(jobOperations("closed", true)).toEqual([]);
    expect(jobOperations("archived", true)).toEqual([]);
    expect(jobOperations("open", false)).toEqual([]);
    expect(jobOperations("draft", false)).toEqual([]);
  });
});

describe("operationStatus", () => {
  it("maps discard and close to closed", () => {
    expect(operationStatus("discard")).toBe("closed");
    expect(operationStatus("close")).toBe("closed");
    expect(operationStatus("pause")).toBe("paused");
    expect(operationStatus("open")).toBe("open");
  });
});

describe("editorStatusActions (ATS-14)", () => {
  it("keeps Abrir as the button and Descartar in the menu for a draft", () => {
    expect(editorStatusActions("draft", true)).toEqual({ primary: "open", secondary: ["discard"] });
  });
  it("offers Cerrar in the menu of open and paused vacancies", () => {
    expect(editorStatusActions("open", true)).toEqual({ primary: "pause", secondary: ["close"] });
    expect(editorStatusActions("paused", true)).toEqual({ primary: "open", secondary: ["close"] });
  });
  it("offers nothing to readers or on a closed vacancy", () => {
    expect(editorStatusActions("open", false)).toEqual({ primary: undefined, secondary: [] });
    expect(editorStatusActions("closed", true)).toEqual({ primary: undefined, secondary: [] });
  });
});

describe("jobLinkAction (ATS-16)", () => {
  it("gives readers a view link", () => {
    expect(jobLinkAction(true)).toBe("edit");
    expect(jobLinkAction(false)).toBe("view");
  });
});

describe("emptyPipeline (ATS-15)", () => {
  it("asks to open a draft, with the action only for editors", () => {
    expect(emptyPipeline("draft", true)).toEqual({ message: "draft", action: "open" });
    expect(emptyPipeline("draft", false)).toEqual({ message: "draft", action: undefined });
  });
  it("asks to resume a paused vacancy", () => {
    expect(emptyPipeline("paused", true)).toEqual({ message: "paused", action: "resume" });
    expect(emptyPipeline("paused", false)).toEqual({ message: "paused", action: undefined });
  });
  it("invites to add on an open vacancy and says nothing more on a closed one", () => {
    expect(emptyPipeline("open", true)).toEqual({ message: "open", action: undefined });
    expect(emptyPipeline("open", false)).toEqual({ message: "openReadOnly", action: undefined });
    expect(emptyPipeline("closed", true)).toEqual({ message: "closed", action: undefined });
  });
});

describe("staleQueriesAfterJobCommand", () => {
  const target = { orgId: "org", jobId: "job", expectedVersion: 1 };
  it("refreshes the posting, its form and the list links after closing (ATS-14)", () => {
    expect(
      staleQueriesAfterJobCommand({ ...target, action: "set_status", status: "closed" }),
    ).toEqual([
      ["recruiting-posting", "org", "job"],
      ["recruiting-public-form", "org", "job"],
      ["recruiting-posting-links", "org"],
      ["recruiting-public-links", "org"],
    ]);
  });
  it("leaves the posting alone for other commands", () => {
    expect(
      staleQueriesAfterJobCommand({ ...target, action: "set_status", status: "paused" }),
    ).toEqual([]);
    expect(
      staleQueriesAfterJobCommand({ ...target, action: "set_status", status: "open" }),
    ).toEqual([]);
    expect(staleQueriesAfterJobCommand({ ...target, action: "update" })).toEqual([]);
    expect(staleQueriesAfterJobCommand({ orgId: "org", action: "create" })).toEqual([]);
  });
});
