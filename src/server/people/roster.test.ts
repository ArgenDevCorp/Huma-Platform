import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start/server", () => ({ setResponseStatus: vi.fn() }));

import { PAGE, fetchAllPages } from "./roster";

/** A source of `total` rows that records each requested range. */
function source(total: number) {
  const ranges: [number, number][] = [];
  const page = async (from: number, to: number) => {
    ranges.push([from, to]);
    const end = Math.min(to + 1, total);
    const data = from < end ? Array.from({ length: end - from }, (_, i) => from + i) : [];
    return { data, error: null };
  };
  return { page, ranges };
}

describe("fetchAllPages cap (B22 security fixes)", () => {
  it("returns exactly `cap` rows when there are exactly `cap` (10 full pages)", async () => {
    const cap = PAGE * 10;
    const { page, ranges } = source(cap);
    const rows = await fetchAllPages(page, cap);
    expect(rows).toHaveLength(cap);
    // The last request asks for one row past the cap only.
    expect(ranges.at(-1)).toEqual([cap, cap]);
  });

  it("fails when there is one row past the cap", async () => {
    const cap = PAGE * 10;
    const { page } = source(cap + 1);
    await expect(fetchAllPages(page, cap)).rejects.toThrow("failed");
  });

  it("stops on a short page below the cap", async () => {
    const { page, ranges } = source(PAGE + 5);
    const rows = await fetchAllPages(page, PAGE * 10);
    expect(rows).toHaveLength(PAGE + 5);
    expect(ranges).toHaveLength(2);
  });

  it("handles a cap that is not a multiple of the page size", async () => {
    const cap = PAGE + 500;
    await expect(fetchAllPages(source(cap).page, cap)).resolves.toHaveLength(cap);
    await expect(fetchAllPages(source(cap + 1).page, cap)).rejects.toThrow("failed");
  });
});
