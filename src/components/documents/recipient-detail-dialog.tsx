import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { docCategoryLabelBySlug } from "@/lib/doc-categories";
import { useSignatureEvents } from "@/lib/documents/hooks";
import type { DocumentRow } from "@/lib/files/types";
import { useT } from "@/lib/i18n";
import { formatDateTime } from "@/lib/documents/ui";
import { DocumentStatusBadge } from "./status-badge";
import {
  RecipientActions,
  type RecipientHandlers,
  type RecipientPermissions,
} from "./recipient-actions";

const KNOWN_EVENTS = new Set([
  "link_issued",
  "request_sent",
  "reminded",
  "document_viewed",
  "otp_sent",
  "otp_failed",
  "otp_locked",
  "otp_verified",
  "signed",
  "declined",
  "cancelled",
  "evidence_stored",
  "signed_offline",
  "link_revoked",
]);

export function RecipientDetailDialog({
  row,
  onOpenChange,
  perms,
  busy,
  handlers,
}: {
  row: DocumentRow | null;
  onOpenChange: (open: boolean) => void;
  perms: RecipientPermissions;
  busy: boolean;
  handlers: RecipientHandlers;
}) {
  const { t, lang } = useT();
  const { events, isLoading, error } = useSignatureEvents(row?.id ?? null);
  const signedLegacy =
    row?.storedStatus === "signed" && !row.hasEvidence && row.status !== "evidence_pending";

  return (
    <Dialog open={!!row} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="break-words">{row?.name}</DialogTitle>
          <DialogDescription>{t("documents.b6.detail.title")}</DialogDescription>
        </DialogHeader>
        {row && (
          <div className="space-y-4">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">{t("documents.b6.detail.recipient")}</dt>
              <dd>{row.recipient}</dd>
              <dt className="text-muted-foreground">{t("documents.preview.type")}</dt>
              <dd>{docCategoryLabelBySlug(row.category, t)}</dd>
              <dt className="text-muted-foreground">{t("documents.b6.detail.status")}</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <DocumentStatusBadge status={row.status} />
                {!row.signatureRequired && (
                  <span className="text-xs text-muted-foreground">
                    {t("documents.b6.row.informOnly")}
                  </span>
                )}
              </dd>
              <dt className="text-muted-foreground">{t("documents.b6.detail.email")}</dt>
              <dd className="break-all">
                {row.signerEmail || row.recipientEmail || t("documents.b6.row.noEmail")}
              </dd>
              <dt className="text-muted-foreground">{t("documents.b6.detail.sent")}</dt>
              <dd>{row.sentAt}</dd>
              {row.dueDate && (
                <>
                  <dt className="text-muted-foreground">{t("documents.b6.detail.due")}</dt>
                  <dd>{row.dueDate}</dd>
                </>
              )}
              {row.linkExpiresAt && row.storedStatus === "pending" && (
                <>
                  <dt className="text-muted-foreground">{t("documents.b6.detail.linkExpires")}</dt>
                  <dd>{formatDateTime(row.linkExpiresAt, lang)}</dd>
                </>
              )}
              {row.signatureRequired && (
                <>
                  <dt className="text-muted-foreground">{t("documents.b6.detail.viewed")}</dt>
                  <dd>
                    {row.viewedAt
                      ? formatDateTime(row.viewedAt, lang)
                      : t("documents.b6.row.notViewed")}
                  </dd>
                </>
              )}
              {row.signedAt && (
                <>
                  <dt className="text-muted-foreground">{t("documents.b6.detail.signed")}</dt>
                  <dd>{row.signedAt}</dd>
                </>
              )}
              {row.declinedAt && (
                <>
                  <dt className="text-muted-foreground">{t("documents.b6.detail.declined")}</dt>
                  <dd>{formatDateTime(row.declinedAt, lang)}</dd>
                </>
              )}
              {row.declineReason && (
                <>
                  <dt className="text-muted-foreground">
                    {t("documents.b6.detail.declineReason")}
                  </dt>
                  <dd className="whitespace-pre-wrap break-words">{row.declineReason}</dd>
                </>
              )}
              {row.message && (
                <>
                  <dt className="text-muted-foreground">{t("documents.preview.message")}</dt>
                  <dd className="whitespace-pre-wrap break-words">{row.message}</dd>
                </>
              )}
            </dl>

            {row.status === "evidence_pending" && (
              <p className="text-xs text-muted-foreground">
                {t("documents.b6.detail.evidencePending")}
              </p>
            )}
            {signedLegacy && (
              <p className="text-xs text-muted-foreground">{t("documents.b6.detail.noEvidence")}</p>
            )}

            <section className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t("documents.b6.detail.timeline")}
              </h3>
              {isLoading && (
                <p className="text-xs text-muted-foreground" role="status">
                  {t("documents.b6.detail.timelineLoading")}
                </p>
              )}
              {!isLoading && !!error && (
                <p className="text-xs text-destructive" role="alert">
                  {t("documents.b6.detail.timelineError")}
                </p>
              )}
              {!isLoading && !error && events.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  {t("documents.b6.detail.timelineEmpty")}
                </p>
              )}
              {events.length > 0 && (
                <ol className="space-y-2 border-l border-border pl-4">
                  {events.map((e, i) => (
                    <li key={`${e.occurredAt}-${i}`} className="text-sm">
                      <p className="font-medium">
                        {t(`documents.b6.event.${KNOWN_EVENTS.has(e.type) ? e.type : "unknown"}`)}
                        {e.actorName && (
                          <span className="font-normal text-muted-foreground">
                            {" "}
                            {t("documents.b6.detail.by", { name: e.actorName })}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDateTime(e.occurredAt, lang)}
                        {e.ip && <> · {e.ip}</>}
                      </p>
                      {e.userAgent && (
                        <p className="break-all text-[11px] text-muted-foreground">{e.userAgent}</p>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </section>
            {(row.hasFile || row.hasEvidence || row.hasOfflineScan) && (
              <p className="text-xs text-muted-foreground">{t("files.download.notScanned")}</p>
            )}
          </div>
        )}
        <DialogFooter className="flex-wrap gap-2 sm:justify-start">
          {row && (
            <RecipientActions
              row={row}
              perms={perms}
              busy={busy}
              handlers={handlers}
              showDownloads
            />
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("documents.actions.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
