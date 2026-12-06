/**
 * Renderer seam (decision 24). One implementation today, pdf-lib with the engine of this
 * folder. A Browser Run renderer would be another implementation, with its own PoC and review.
 */
import { renderPdf, type RenderInput, type RenderedPdf } from "./render";

export type PdfRenderer = { render(input: RenderInput): Promise<RenderedPdf> };

export const pdfLibRenderer: PdfRenderer = { render: renderPdf };
