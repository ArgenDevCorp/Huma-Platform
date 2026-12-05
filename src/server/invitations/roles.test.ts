import { describe, expect, it } from "vitest";
import { canGrantRole } from "./roles";
import {
  acceptInviteLink,
  generateInviteToken,
  hashInviteToken,
  inviteLinkFromNonce,
  newInviteLink,
} from "./tokens";

const SECRET = "huma-test-link-signing-secret-0123456789";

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

describe("derived invite links (B4)", () => {
  it("recomputes the fixed vector of the design (§3)", async () => {
    expect(await inviteLinkFromNonce("http://app.test", "AAECAwQFBgcICQoLDA0ODw", SECRET)).toBe(
      "http://app.test/auth/accept-invite?token=cxwEUNyO7SqfxuEqsSf0PDrsPu4y4tDf1LOK0XV8MV4", // gitleaks:allow (fixed test vector)
    );
  });
  it("issues a nonce whose recomputed link carries the same token and hash", async () => {
    const { nonce, token, tokenHash } = await newInviteLink(SECRET);
    expect(nonce).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(tokenHash).toBe(await hashInviteToken(token));
    expect(await inviteLinkFromNonce("http://app.test", nonce, SECRET)).toBe(
      acceptInviteLink("http://app.test", token),
    );
  });
});
