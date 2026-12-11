import { describe, expect, it } from "vitest";
import { catalogs } from "@/locales";
import { ANALYTICS_INFO_IDS, infoKey, kpiInfoKeys } from "./info";
import type { KpiKey } from "./people";

const KPI_KEYS: KpiKey[] = [
  "payroll",
  "hires",
  "exits",
  "turnover",
  "net",
  "tenure",
  "toExit",
  "onb",
];

describe("analytics info texts", () => {
  it("every card has an explanation in Spanish and English", () => {
    for (const id of ANALYTICS_INFO_IDS) {
      expect(catalogs.es[infoKey(id)], `es ${id}`).toBeTruthy();
      expect(catalogs.en[infoKey(id)], `en ${id}`).toBeTruthy();
    }
  });

  it("every KPI has its text and the right change note", () => {
    for (const key of KPI_KEYS) {
      const keys = kpiInfoKeys(key);
      for (const k of keys) expect(catalogs.es[k], k).toBeTruthy();
    }
    expect(kpiInfoKeys("payroll")[1]).toBe("analytics.info.deltaPoint");
    expect(kpiInfoKeys("tenure")[1]).toBe("analytics.info.deltaPoint");
    expect(kpiInfoKeys("hires")).toEqual(["analytics.info.kpiHires", "analytics.info.deltaPeriod"]);
    expect(kpiInfoKeys("toExit")[0]).toBe("analytics.info.kpiToExit");
  });

  it("the cost explanations show the editable assumption", () => {
    for (const lang of ["es", "en"] as const) {
      expect(catalogs[lang]["analytics.info.qCost"]).toContain("{cost}");
      expect(catalogs[lang]["analytics.info.cost"]).toContain("{cost}");
    }
  });
});
