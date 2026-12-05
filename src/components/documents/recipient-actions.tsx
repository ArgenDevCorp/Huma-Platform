import { Bell, Download, FileCheck2, FileText, Link2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { availableActions, type RecipientPermissions } from "@/lib/documents/ui";
import type { DocumentRow } from "@/lib/files/types";
import { useT } from "@/lib/i18n";

export type { RecipientPermissions };

export type RecipientHandlers = {
  remind: (row: DocumentRow) => void;
  reissue: (row: DocumentRow) => void;
  cancel: (row: DocumentRow) => void;
  offline: (row: DocumentRow) => void;
  downloadOriginal: (row: DocumentRow) => void;
  downloadEvidence: (row: DocumentRow) => void;
  downloadScan: (row: DocumentRow) => void;
};

export function RecipientActions({
  row,
  perms,
  busy,
  handlers,
  showDownloads = false,
}: {
  row: DocumentRow;
  perms: RecipientPermissions;
  busy: boolean;
  handlers: RecipientHandlers;
  showDownloads?: boolean;
}) {
  const { t, lang } = useT();
  const a = availableActions(row, perms);
  const remindTitle = a.remindAt
    ? t("documents.b6.actions.remindAvailableAt", {
        time: new Date(a.remindAt).toLocaleTimeString(lang === "en" ? "en-US" : "es-AR", {
          hour: "2-digit",
          minute: "2-digit",
        }),
      })
    : undefined;
  return (
    <>
      {a.remind && (
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5"
          disabled={busy || !!a.remindAt}
          title={remindTitle}
          onClick={() => handlers.remind(row)}
        >
          <Bell className="h-3.5 w-3.5" /> {t("documents.b6.actions.remind")}
        </Button>
      )}
      {a.reissue && (
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5"
          disabled={busy}
          onClick={() => handlers.reissue(row)}
        >
          <Link2 className="h-3.5 w-3.5" /> {t("documents.b6.actions.reissue")}
        </Button>
      )}
      {a.offline && (
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5"
          disabled={busy}
          onClick={() => handlers.offline(row)}
        >
          <Upload className="h-3.5 w-3.5" /> {t("documents.b6.actions.offline")}
        </Button>
      )}
      {showDownloads && a.downloadOriginal && (
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5"
          disabled={busy}
          onClick={() => handlers.downloadOriginal(row)}
        >
          <FileText className="h-3.5 w-3.5" /> {t("documents.b6.actions.downloadOriginal")}
        </Button>
      )}
      {showDownloads && a.downloadEvidence && (
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5"
          disabled={busy}
          onClick={() => handlers.downloadEvidence(row)}
        >
          <FileCheck2 className="h-3.5 w-3.5" /> {t("documents.b6.actions.downloadEvidence")}
        </Button>
      )}
      {showDownloads && a.downloadScan && (
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5"
          disabled={busy}
          onClick={() => handlers.downloadScan(row)}
        >
          <Download className="h-3.5 w-3.5" /> {t("documents.b6.actions.downloadScan")}
        </Button>
      )}
      {a.cancel && (
        <Button
          size="sm"
          variant="ghost"
          className="gap-1.5 text-destructive"
          disabled={busy}
          onClick={() => handlers.cancel(row)}
        >
          <X className="h-3.5 w-3.5" /> {t("documents.b6.actions.cancel")}
        </Button>
      )}
    </>
  );
}
