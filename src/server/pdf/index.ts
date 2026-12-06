/**
 * Template → PDF pipeline (decision 17): expand company blocks → sanitize → parse → fill the
 * variables on the tree → layout → draw. Everything is pure except pdf-lib's lazy import.
 */
import { expandBlocks } from "@/lib/email-templates/rich-text";
import type { PageSettings } from "@/lib/doc-templates/types";
import type { DocBlock } from "./ast";
import { fillBlocks } from "./fill-ast";
import { parseTemplateHtml } from "./parse-html";
import { pdfLibRenderer, type PdfRenderer } from "./renderer";
import type { RenderedPdf } from "./render";

export type TemplatePdfInput = {
  body: string;
  settings: PageSettings;
  /** Live, non-archived company blocks: key → body. */
  blocks: Readonly<Record<string, string>>;
  values: Readonly<Record<string, string>>;
  /** Keys rendered as a fill-in line (allowBlank). */
  blank?: ReadonlySet<string>;
  logo: { bytes: Uint8Array; mime: string } | null;
  meta: { title: string; subject: string; lang: "es" | "en"; createdAt: Date };
  labels: { page: string };
  reference: string | null;
  notice: string | null;
};

/** Parses and fills a template body (exported for the precheck and the tests). */
export function templateTree(
  body: string,
  blocks: Readonly<Record<string, string>>,
  fill?: { values: Readonly<Record<string, string>>; blank?: ReadonlySet<string> },
): DocBlock[] {
  const tree = parseTemplateHtml(expandBlocks(body, blocks));
  return fill ? fillBlocks(tree, fill) : tree;
}

function blockTree(key: string | null, input: TemplatePdfInput): DocBlock[] {
  if (!key || !input.blocks[key]) return [];
  // Blocks only use company variables (decision 33).
  return templateTree(`<div data-block="${key}"></div>`, input.blocks, { values: input.values });
}

export async function renderTemplatePdf(
  input: TemplatePdfInput,
  renderer: PdfRenderer = pdfLibRenderer,
): Promise<RenderedPdf> {
  return renderer.render({
    body: templateTree(input.body, input.blocks, { values: input.values, blank: input.blank }),
    header: blockTree(input.settings.header.blockKey, input),
    footer: blockTree(input.settings.footer.blockKey, input),
    settings: input.settings,
    logo: input.logo,
    meta: input.meta,
    labels: input.labels,
    reference: input.reference,
    notice: input.notice,
  });
}

export { PdfError } from "./ast";
export type { RenderedPdf } from "./render";
