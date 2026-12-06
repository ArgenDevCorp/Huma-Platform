/** Document tree of the PDF engine (decisions 17 and 18). Built from sanitized template HTML. */

export type Align = "left" | "center" | "right" | "justify";

export type Marks = {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  link?: boolean;
};

export type Inline =
  | { type: "text"; text: string; marks: Marks }
  /** A `{{key}}` written literally in the stored HTML (entities never become variables). */
  | { type: "var"; key: string; marks: Marks }
  | { type: "break" };

export type TableCell = { colspan: number; header: boolean; blocks: DocBlock[] };
export type TableRow = { header: boolean; cells: TableCell[] };

export type DocBlock =
  | { type: "paragraph"; align: Align; inlines: Inline[] }
  | { type: "heading"; level: 1 | 2 | 3; align: Align; inlines: Inline[] }
  | { type: "list"; ordered: boolean; items: DocBlock[][] }
  | { type: "quote"; blocks: DocBlock[] }
  | { type: "rule" }
  | { type: "pageBreak" }
  | { type: "table"; rows: TableRow[] };

export const LIMITS = {
  maxPages: 30,
  maxDepth: 8,
  maxColumns: 20,
  maxRows: 300,
  maxBodyChars: 50_000,
  maxTitleChars: 200,
} as const;

export type PdfErrorCode =
  | "too_many_pages"
  | "layout_failed"
  | "layout_row_too_tall"
  | "unsupported_characters";

export class PdfError extends Error {
  constructor(
    public readonly code: PdfErrorCode,
    public readonly detail: string[] = [],
  ) {
    super(code);
    this.name = "PdfError";
  }
}
