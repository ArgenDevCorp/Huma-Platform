/** Page preview rendered from the LOCAL file with pdf.js (decision 21). */
import { useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useT } from "@/lib/i18n";
import { openLocalPdf, renderPage } from "./analyze";

export function ThumbnailDialog({
  source,
  pages,
  onClose,
}: {
  source: Blob | Uint8Array | null;
  pages: number[];
  onClose: () => void;
}) {
  const { t } = useT();
  const [error, setError] = useState(false);
  const refs = useRef<(HTMLCanvasElement | null)[]>([]);
  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    let destroy: (() => Promise<void>) | null = null;
    (async () => {
      try {
        const doc = await openLocalPdf(source);
        destroy = () => doc.destroy();
        for (const [i, page] of pages.entries()) {
          const canvas = refs.current[i];
          if (cancelled || !canvas || page > doc.numPages) continue;
          await renderPage(doc, page, canvas);
        }
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
      void destroy?.();
    };
  }, [source, pages]);
  return (
    <Dialog open={!!source} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("payslips.review.preview")}</DialogTitle>
          <DialogDescription>{t("payslips.review.previewHint")}</DialogDescription>
        </DialogHeader>
        {error && <p className="text-sm text-destructive">{t("payslips.errors.unreadable")}</p>}
        <div className="space-y-3">
          {pages.map((p, i) => (
            <canvas
              key={p}
              ref={(el) => {
                refs.current[i] = el;
              }}
              className="w-full rounded border"
            />
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
