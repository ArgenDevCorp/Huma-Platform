import { describe, expect, it } from "vitest";
import { roleChangeConfirmation, statusChangeConfirmation } from "./member-confirmation";

describe("roleChangeConfirmation (PL-11)", () => {
  it("asks before giving full access", () => {
    expect(roleChangeConfirmation("member", "admin")).toEqual({ kind: "promote", to: "admin" });
    expect(roleChangeConfirmation("leader", "owner")).toEqual({ kind: "promote", to: "owner" });
    expect(roleChangeConfirmation("admin", "owner")).toEqual({ kind: "promote", to: "owner" });
  });
  it("asks before taking full access away", () => {
    expect(roleChangeConfirmation("admin", "member")).toEqual({
      kind: "demote",
      from: "admin",
      to: "member",
    });
    expect(roleChangeConfirmation("owner", "admin")).toEqual({
      kind: "demote",
      from: "owner",
      to: "admin",
    });
  });
  it("applies leader / member changes and no-ops at once", () => {
    expect(roleChangeConfirmation("member", "leader")).toBeNull();
    expect(roleChangeConfirmation("leader", "member")).toBeNull();
    expect(roleChangeConfirmation("admin", "admin")).toBeNull();
  });
});

describe("statusChangeConfirmation (PL-11)", () => {
  it("asks before suspending, not before reactivating", () => {
    expect(statusChangeConfirmation("active")).toEqual({ kind: "suspend" });
    expect(statusChangeConfirmation("suspended")).toBeNull();
  });
});
