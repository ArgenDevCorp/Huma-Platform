import { describe, expect, it } from "vitest";
import { isLocalSupabaseUrl, remoteGuardError, seedGuardError, targetHost } from "./seed-guard";

const LOCAL = "http://127.0.0.1:44321";
const REMOTE = "https://abcd.supabase.co";

describe("isLocalSupabaseUrl", () => {
  it.each([LOCAL, "http://localhost:54321", "http://[::1]:54321", "http://api.localhost"])(
    "%s is local",
    (url) => expect(isLocalSupabaseUrl(url)).toBe(true),
  );
  it.each([REMOTE, "https://127.0.0.1.evil.test", "not a url", ""])("%s is not local", (url) =>
    expect(isLocalSupabaseUrl(url)).toBe(false),
  );
});

describe("seedGuardError", () => {
  const base = { url: LOCAL, remote: false, force: false, nonDemoEmployees: 0 };

  it("allows a local stack and an org without real people", () => {
    expect(seedGuardError(base)).toBeNull();
  });

  it("refuses a remote project unless --remote is passed", () => {
    expect(seedGuardError({ ...base, url: REMOTE })).toMatch(/abcd\.supabase\.co.*--remote/);
    expect(seedGuardError({ ...base, url: REMOTE, remote: true })).toBeNull();
  });

  it("refuses an org that already has non-demo employees unless --force is passed", () => {
    expect(seedGuardError({ ...base, nonDemoEmployees: 3 })).toMatch(/3 non-demo.*--force/);
    expect(seedGuardError({ ...base, nonDemoEmployees: 3, force: true })).toBeNull();
  });

  it("never echoes anything but the host", () => {
    expect(targetHost("https://user:secret@abcd.supabase.co/rest/v1")).toBe("abcd.supabase.co");
  });
});

describe("remoteGuardError (admin:bootstrap)", () => {
  it("allows a local stack without --remote", () => {
    expect(remoteGuardError(LOCAL, false, "write to it")).toBeNull();
  });

  it("refuses a remote project without --remote and names the host", () => {
    expect(remoteGuardError(REMOTE, false, "write to it")).toMatch(
      /abcd\.supabase\.co.*--remote to write to it/,
    );
  });

  it("allows a remote project with --remote", () => {
    expect(remoteGuardError(REMOTE, true, "write to it")).toBeNull();
  });

  it("refuses an invalid or empty SUPABASE_URL without --remote", () => {
    expect(remoteGuardError("", false)).toMatch(/invalid SUPABASE_URL/);
  });
});
