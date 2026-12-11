import { describe, expect, it } from "vitest";
import { PEOPLE_VIEWS } from "./schemas";
import { peopleColumns } from "./list-columns";

describe("peopleColumns", () => {
  it("always includes the file number", () => {
    for (const view of PEOPLE_VIEWS) {
      expect(peopleColumns(view, { exitDetails: false })[0].key).toBe("fileNumber");
    }
  });
  it("drops exit details without permission", () => {
    const keys = peopleColumns("exits", { exitDetails: false }).map((c) => c.key);
    expect(keys).not.toContain("reason");
    expect(keys).not.toContain("exitType");
    expect(keys).not.toContain("rehireable");
    expect(keys).toContain("exitDate");
    expect(peopleColumns("exits", { exitDetails: true }).map((c) => c.key)).toContain("reason");
  });
  it("Todos has the old Historial columns plus country", () => {
    expect(peopleColumns("all", { exitDetails: true }).map((c) => c.key)).toEqual([
      "fileNumber",
      "name",
      "position",
      "department",
      "country",
      "hireDate",
      "exitDate",
      "tenure",
      "workEmail",
      "personalEmail",
      "lifecycle",
    ]);
  });
});
