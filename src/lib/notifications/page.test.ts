import { describe, expect, it } from "vitest";
import {
  unreadSummary,
  closeNotificationPage,
  decodeNotificationCursor,
  encodeNotificationCursor,
  fillNotificationPage,
  notificationsAfterFilter,
} from "./page";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const row = (
  n: number,
  createdAt = `2026-12-${String(30 - n).padStart(2, "0")}T10:00:00.123456+00:00`,
) => ({
  id: ID(n),
  createdAt,
});

describe("notification cursor (OPS-10)", () => {
  it("round-trips the exact timestamp (microseconds and offset)", () => {
    const c = { createdAt: "2026-12-10T12:34:56.123456+00:00", id: ID(1) };
    expect(decodeNotificationCursor(encodeNotificationCursor(c))).toEqual(c);
    const z = { createdAt: "2026-12-10T12:34:56Z", id: ID(2) };
    expect(decodeNotificationCursor(encodeNotificationCursor(z))).toEqual(z);
  });
  it("rejects anything else, so no free text reaches the filter", () => {
    expect(decodeNotificationCursor(undefined)).toBeNull();
    expect(decodeNotificationCursor("")).toBeNull();
    expect(decodeNotificationCursor("2026-12-10|not-a-uuid")).toBeNull();
    expect(decodeNotificationCursor(`2026-12-10T00:00:00Z),id.gt.(x|${ID(1)}`)).toBeNull();
    expect(decodeNotificationCursor(`yesterday|${ID(1)}`)).toBeNull();
  });
  it("filters rows after the cursor in created_at desc, id asc order", () => {
    expect(notificationsAfterFilter({ createdAt: "2026-12-10T12:00:00.5+00:00", id: ID(7) })).toBe(
      `created_at.lt."2026-12-10T12:00:00.5+00:00",and(created_at.eq."2026-12-10T12:00:00.5+00:00",id.gt.${ID(7)})`,
    );
  });
});

describe("notification pages", () => {
  it("skips dismissed rows and keeps scanning until the page is full", () => {
    const page: { id: string; createdAt: string }[] = [];
    const dismissed = new Set([ID(1), ID(3)]);
    expect(fillNotificationPage(page, [row(1), row(2), row(3)], dismissed, 2)).toEqual({
      done: false,
    });
    expect(page.map((r) => r.id)).toEqual([ID(2)]);
    expect(fillNotificationPage(page, [row(4), row(5), row(6)], dismissed, 2)).toEqual({
      done: true,
    });
    const out = closeNotificationPage(page, 2);
    expect(out.items.map((r) => r.id)).toEqual([ID(2), ID(4)]);
    // The next page starts after the last item shown (row 5 is not lost).
    expect(out.nextCursor).toBe(encodeNotificationCursor(row(4)));
  });
  it("has no next page when the rows run out", () => {
    const page: { id: string; createdAt: string }[] = [];
    fillNotificationPage(page, [row(1), row(2)], new Set(), 2);
    expect(closeNotificationPage(page, 2)).toEqual({ items: [row(1), row(2)], nextCursor: null });
    expect(closeNotificationPage([], 2)).toEqual({ items: [], nextCursor: null });
  });
  it("keeps rows created in the same instant apart by id", () => {
    const at = "2026-12-10T10:00:00+00:00";
    const page: { id: string; createdAt: string }[] = [];
    fillNotificationPage(page, [row(1, at), row(2, at), row(3, at)], new Set(), 1);
    const out = closeNotificationPage(page, 1);
    expect(decodeNotificationCursor(out.nextCursor)).toEqual({ createdAt: at, id: ID(1) });
  });
});

describe("unreadSummary", () => {
  it("is exact once every page is loaded", () => {
    expect(unreadSummary(3, false)).toEqual({ kind: "exact", count: 3 });
    expect(unreadSummary(0, false)).toEqual({ kind: "none" });
  });

  it("is a lower bound while more pages remain", () => {
    expect(unreadSummary(20, true)).toEqual({ kind: "atLeast", count: 20 });
    expect(unreadSummary(0, true)).toEqual({ kind: "unknown" });
  });
});
