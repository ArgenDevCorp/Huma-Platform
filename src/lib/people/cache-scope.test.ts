import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { clearPeopleCache, scopePeopleCacheToUser } from "./cache-scope";

const ROSTER = ["people", "org-1", "roster"];
const FILES = ["files", "org-1", "employee", "e-1"];
const DOCUMENTS = ["documents", "org-1", "list"];
const NOTIFICATIONS = ["org-notifications", "org-1"];
const OTHER = ["settings"];

function seeded() {
  const qc = new QueryClient();
  qc.setQueryData(ROSTER, { rows: [{ personalEmail: "a@x.test" }] });
  qc.setQueryData(FILES, { files: [], folders: [] });
  qc.setQueryData(DOCUMENTS, { rows: [] });
  qc.setQueryData(NOTIFICATIONS, { items: [] });
  qc.setQueryData(OTHER, { theme: "dark" });
  return qc;
}

describe("scopePeopleCacheToUser", () => {
  it("keeps the cache for the first and the same user", () => {
    const qc = seeded();
    expect(scopePeopleCacheToUser(qc, "user-a")).toBe(false);
    expect(scopePeopleCacheToUser(qc, "user-a")).toBe(false);
    expect(qc.getQueryData(ROSTER)).toBeDefined();
  });

  it("drops only people queries when another user signs in on the same client", () => {
    const qc = seeded();
    scopePeopleCacheToUser(qc, "user-a");
    expect(scopePeopleCacheToUser(qc, "user-b")).toBe(true);
    expect(qc.getQueryData(ROSTER)).toBeUndefined();
    expect(qc.getQueryData(FILES)).toBeUndefined();
    expect(qc.getQueryData(DOCUMENTS)).toBeUndefined();
    expect(qc.getQueryData(NOTIFICATIONS)).toBeUndefined();
    expect(qc.getQueryData(OTHER)).toBeDefined();
  });

  it("logout clears the people cache and forgets its owner", () => {
    const qc = seeded();
    scopePeopleCacheToUser(qc, "user-a");
    clearPeopleCache(qc);
    expect(qc.getQueryData(ROSTER)).toBeUndefined();
    expect(qc.getQueryData(FILES)).toBeUndefined();
    expect(scopePeopleCacheToUser(qc, "user-b")).toBe(false);
  });
});
