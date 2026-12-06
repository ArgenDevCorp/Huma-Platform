/** Groups the pages of a single PDF into payslips (decision 18). Pure. */
import { MAX_ITEM_PAGES } from "../limits";
import type { PageGroup, PageIdentifiers } from "./types";

export function groupPages(pages: readonly PageIdentifiers[]): PageGroup[] {
  const groups: PageGroup[] = [];
  pages.forEach((page, index) => {
    const n = index + 1;
    const last = groups.at(-1);
    if (page.cuils.length >= 2) {
      groups.push({
        pageFrom: n,
        pageTo: n,
        cuil: null,
        fileNumber: null,
        reason: "multiple_identifiers",
      });
      return;
    }
    const cuil = page.cuils[0] ?? null;
    if (cuil === null) {
      if (last) {
        // Continuation sheet: joins the previous payslip.
        last.pageTo = n;
        if (last.fileNumber === null) last.fileNumber = page.fileNumber;
      } else {
        groups.push({
          pageFrom: n,
          pageTo: n,
          cuil: null,
          fileNumber: page.fileNumber,
          reason: null,
        });
      }
      return;
    }
    if (last && last.cuil === cuil && last.reason !== "multiple_identifiers") {
      last.pageTo = n;
      return;
    }
    groups.push({ pageFrom: n, pageTo: n, cuil, fileNumber: page.fileNumber, reason: null });
  });

  const seen = new Map<string, number>();
  for (const g of groups) if (g.cuil) seen.set(g.cuil, (seen.get(g.cuil) ?? 0) + 1);
  for (const g of groups) {
    if (g.reason) continue;
    if (g.pageTo - g.pageFrom + 1 > MAX_ITEM_PAGES) g.reason = "too_many_pages";
    else if (g.cuil && (seen.get(g.cuil) ?? 0) > 1) g.reason = "repeated_identifier";
  }
  return groups;
}

/**
 * Joins two adjacent groups (review action "join with previous / next"). A page with several
 * CUILs (`multiple_identifiers`, cuil null) keeps the result ambiguous: joining a summary sheet
 * to a payslip must never turn it into one person's payslip.
 */
export function joinGroups(a: PageGroup, b: PageGroup): PageGroup {
  const [first, second] = a.pageFrom <= b.pageFrom ? [a, b] : [b, a];
  const pages = second.pageTo - first.pageFrom + 1;
  const cuils = [first.cuil, second.cuil].filter((c): c is string => c !== null);
  const distinct = new Set(cuils);
  const several =
    distinct.size > 1 ||
    first.reason === "multiple_identifiers" ||
    second.reason === "multiple_identifiers";
  return {
    pageFrom: first.pageFrom,
    pageTo: second.pageTo,
    cuil: !several && distinct.size === 1 ? cuils[0] : null,
    fileNumber: first.fileNumber ?? second.fileNumber,
    reason: several ? "multiple_identifiers" : pages > MAX_ITEM_PAGES ? "too_many_pages" : null,
  };
}
