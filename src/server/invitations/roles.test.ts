import { describe, expect, it } from "vitest";
import { canGrantRole } from "./roles";
import { acceptInviteLink, generateInviteToken, hashInviteToken } from "./tokens";

describe("canGrantRole", () => {
  it("lets owners grant any role", () => {
    expect(canGrantRole("owner", "owner")).toBe(true);
    expect(canGrantRole("owner", "member")).toBe(true);
  });
  it("never lets admins grant owner", () => {
    expect(canGrantRole("admin", "owner")).toBe(false);
    expect(canGrantRole("admin", "admin")).toBe(true);
    expect(canGrantRole("admin", "leader")).toBe(true);
  });
  it("denies leaders and members", () => {
    expect(canGrantRole("leader", "member")).toBe(false);
    expect(canGrantRole("member", "member")).toBe(false);
  });
});

describe("invite tokens", () => {
  it("hashes to 64 hex chars and differs per token", async () => {
    const a = generateInviteToken();
    const b = generateInviteToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await hashInviteToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashInviteToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
  it("builds the acceptance link", () => {
    expect(acceptInviteLink("http://localhost:8080", "x_y")).toBe(
      "http://localhost:8080/auth/accept-invite?token=x_y",
    );
  });
});
