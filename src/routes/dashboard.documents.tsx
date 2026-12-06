import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { PageTitle } from "@/components/page-title";
import type React from "react";
import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  CheckCircle2,
  Clock,
  Eye,
  FileSignature,
  FileText,
  Plus,
  Search,
  XCircle,
} from "lucide-react";
import {
  DOC_CATEGORY_SLUGS,
  docCategoryLabelBySlug,
  type DocCategorySlug,
} from "@/lib/doc-categories";
import { useActiveOrg, useModuleAccess, useOrgToday, usePayrollModel } from "@/lib/people/hooks";
import { accessQueryOptions } from "@/lib/people/queries";
import {
  documentErrorKey,
  useDocumentActions,
  useDocuments,
  useDocumentsState,
} from "@/lib/documents/hooks";
import {
  DOCUMENT_STATUSES,
  STATUS_GROUP,
  linkDaysFor,
  type StatusGroup,
} from "@/lib/documents/status";
import { documentsKeys, documentsQueryOptions } from "@/lib/files/queries";
import type { DocumentRow, DocumentStatus } from "@/lib/files/types";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { translate, useT } from "@/lib/i18n";
import { DocumentStatusBadge } from "@/components/documents/status-badge";
import { GenerateDocumentDialog } from "@/components/doc-templates/generate/generate-document-dialog";
import { docPermissions } from "@/lib/doc-templates/hooks";
import { SendDocumentDialog } from "@/components/documents/send-document-dialog";
import { OfflineSignDialog } from "@/components/documents/offline-sign-dialog";
import { RecipientDetailDialog } from "@/components/documents/recipient-detail-dialog";
import { formatDateTime } from "@/lib/documents/ui";
import {
  RecipientActions,
  type RecipientHandlers,
  type RecipientPermissions,
} from "@/components/documents/recipient-actions";

export const Route = createFileRoute("/dashboard/documents")({
  head: () => humaHead(translate("documents.meta.title"), translate("documents.meta.description")),
  // Document rows dehydrated after SSR (skipped without documents access).
  loader: async ({ context }) => {
    const orgId = context.session.activeOrganizationId;
    if (!orgId) return;
    const { access } = await context.queryClient.ensureQueryData(accessQueryOptions(orgId));
    if (access.documents !== "none")
      await context.queryClient.prefetchQuery(documentsQueryOptions(orgId));
  },
  component: DocumentsPage,
});

function DocumentsPage() {
  const { t } = useT();
  // Same rule as the server: listing needs documents:view.
  if (useModuleAccess().documents === "none")
    return (
      <div className="space-y-6">
        <PageTitle>{t("documents.title")}</PageTitle>
        <Card className="p-8 text-center text-muted-foreground">
          {t("shell.noModuleAccess", { module: t("shell.nav.documents") })}
        </Card>
      </div>
    );
  return <DocumentsContent />;
}

const TABS: StatusGroup[] = ["open", "completed", "closed"];

function DocumentsContent() {
  const { t, lang } = useT();
  const docs = useDocuments();
  const { isLoading, error } = useDocumentsState();
  const actions = useDocumentActions();
  const queryClient = useQueryClient();
  const { orgId } = useActiveOrg();
  const today = useOrgToday();
  const access = useModuleAccess();
  const [tab, setTab] = useState<StatusGroup>("open");
  const [openNew, setOpenNew] = useState(false);
  const [openGen, setOpenGen] = useState(false);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | DocCategorySlug>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | DocumentStatus>("all");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [offlineId, setOfflineId] = useState<string | null>(null);
  // Recipient ids with an action in flight (prevents double submits).
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const { active } = usePayrollModel();

  // Server rules: actions need documents:edit; the paper signature also records:edit (the scan
  // goes to the employee record). Listing, the timeline and downloads need documents:view.
  const perms: RecipientPermissions = {
    canEdit: access.documents === "edit",
    canOffline: access.documents === "edit" && access.records === "edit",
  };

  const kpis = useMemo(() => {
    const count = (g: StatusGroup) => docs.filter((d) => STATUS_GROUP[d.status] === g).length;
    return {
      total: docs.length,
      open: count("open"),
      completed: count("completed"),
      declined: docs.filter((d) => d.status === "declined").length,
    };
  }, [docs]);

  const matches = (d: DocumentRow) => {
    const q = query.trim().toLowerCase();
    const okQ =
      !q ||
      [d.name, d.recipient, docCategoryLabelBySlug(d.category, t)]
        .join(" ")
        .toLowerCase()
        .includes(q);
    const okT = typeFilter === "all" || d.category === typeFilter;
    const okS = statusFilter === "all" || d.status === statusFilter;
    return okQ && okT && okS;
  };
  const filtered = docs.filter(matches);
  const byTab = (g: StatusGroup) => filtered.filter((d) => STATUS_GROUP[d.status] === g);
  const list = byTab(tab);

  const detail = detailId ? (docs.find((d) => d.id === detailId) ?? null) : null;
  const offline = offlineId ? (docs.find((d) => d.id === offlineId) ?? null) : null;

  const run = async (id: string, action: () => Promise<void>) => {
    if (busy.has(id)) return;
    setBusy((prev) => new Set(prev).add(id));
    try {
      await action();
    } catch (err) {
      toast.error(t(documentErrorKey(err)));
    } finally {
      setBusy((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const handlers: RecipientHandlers = {
    // The reminder is a real mail: with a live link it carries the link (B6), otherwise the
    // plain B4 reminder. The server limits it to one per hour and three per day.
    remind: (d) =>
      void run(d.id, async () => {
        await actions.remind(d.id);
        const to = d.signerEmail || d.recipientEmail;
        toast.success(t("documents.b6.toast.reminded", { name: d.recipient }), {
          description: to
            ? t("documents.b6.toast.remindedTo", { email: to })
            : t("documents.reminder.queuedNoEmail"),
        });
      }),
    reissue: (d) => {
      if (!window.confirm(t("documents.b6.actions.reissueConfirm", { name: d.recipient }))) return;
      void run(d.id, async () => {
        await actions.reissueLink(d.id, linkDaysFor(d.dueDate, today));
        toast.success(t("documents.b6.toast.reissued", { name: d.recipient }));
      });
    },
    cancel: (d) => {
      if (!window.confirm(t("documents.b6.actions.cancelConfirm", { name: d.recipient }))) return;
      void run(d.id, async () => {
        await actions.cancel(d.id);
        toast.success(t("documents.b6.toast.cancelled"));
      });
    },
    offline: (d) => setOfflineId(d.id),
    downloadOriginal: (d) => void run(d.id, () => actions.download(d.id)),
    downloadEvidence: (d) => void run(d.id, () => actions.downloadEvidence(d.id)),
    downloadScan: (d) => void run(d.id, () => actions.downloadOfflineScan(d.id)),
  };

  const retry = () => void queryClient.invalidateQueries({ queryKey: documentsKeys.all(orgId) });
  // A failed background refetch keeps showing the rows already loaded.
  const failed = !isLoading && !!error && docs.length === 0;
  const ready = !isLoading && !failed;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <PageTitle>{t("documents.title")}</PageTitle>
          <p className="text-sm text-muted-foreground">{t("documents.b6.subtitle")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {docPermissions(access).generate && (
            <Button variant="outline" onClick={() => setOpenGen(true)}>
              {t("docGeneration.batchAction")}
            </Button>
          )}
          {perms.canEdit && (
            <Button className="gap-1.5 uppercase font-semibold" onClick={() => setOpenNew(true)}>
              <Plus className="h-4 w-4" /> {t("documents.b6.sendForConformity")}
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          icon={<FileText className="h-4 w-4" />}
          label={t("documents.kpi.total")}
          value={kpis.total}
          tint="#3A1747"
          fg="#E8FD65"
        />
        <KpiCard
          icon={<Clock className="h-4 w-4" />}
          label={t("documents.b6.kpi.pending")}
          value={kpis.open}
          tint="#E8FD65"
          fg="#3A1747"
        />
        <KpiCard
          icon={<CheckCircle2 className="h-4 w-4" />}
          label={t("documents.b6.kpi.completed")}
          value={kpis.completed}
          tint="#A9C9EE"
          fg="#3A1747"
        />
        <KpiCard
          icon={<XCircle className="h-4 w-4" />}
          label={t("documents.b6.kpi.declined")}
          value={kpis.declined}
          tint="#FF9EC7"
          fg="#3A1747"
        />
      </div>

      <Card className="flex flex-wrap items-center gap-3 p-3">
        <div className="relative min-w-[16rem] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("documents.searchPlaceholder")}
            className="pl-9"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as "all" | DocCategorySlug)}
          aria-label={t("documents.filterByType")}
          className="rounded-md border border-border bg-background px-3 py-2 text-sm"
        >
          <option value="all">{t("documents.allTypes")}</option>
          {DOC_CATEGORY_SLUGS.map((c) => (
            <option key={c} value={c}>
              {docCategoryLabelBySlug(c, t)}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            const v = e.target.value as "all" | DocumentStatus;
            setStatusFilter(v);
            if (v !== "all") setTab(STATUS_GROUP[v]);
          }}
          aria-label={t("documents.b6.statusFilter")}
          className="rounded-md border border-border bg-background px-3 py-2 text-sm"
        >
          <option value="all">{t("documents.b6.allStatuses")}</option>
          {DOCUMENT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`documents.b6.status.${s}`)}
            </option>
          ))}
        </select>
      </Card>

      <div className="flex flex-wrap gap-2">
        {TABS.map((g) => (
          <TabPill key={g} active={tab === g} onClick={() => setTab(g)}>
            {t(`documents.b6.tabs.${g}`, { count: byTab(g).length })}
          </TabPill>
        ))}
      </div>

      {isLoading && (
        <Card className="p-8 text-center text-sm text-muted-foreground" role="status">
          {t("documents.state.loading")}
        </Card>
      )}
      {failed && (
        <Card className="flex flex-col items-center gap-3 p-8 text-center text-sm" role="alert">
          <p className="text-destructive">{t("documents.state.error")}</p>
          <Button size="sm" variant="outline" onClick={retry}>
            {t("documents.state.retry")}
          </Button>
        </Card>
      )}

      {ready && (
        <div className="space-y-3">
          {list.length === 0 && (
            <Card className="p-8 text-center text-sm text-muted-foreground">
              {t(`documents.b6.empty.${tab}`)}
            </Card>
          )}
          {list.map((d) => {
            const email = d.signerEmail || d.recipientEmail;
            const legacy = d.storedStatus === "pending" && d.signatureRequired && !d.linkExpiresAt;
            return (
              <Card key={d.id} className="flex flex-wrap items-start gap-4 p-5">
                <div
                  className="grid h-11 w-11 place-items-center rounded-xl"
                  style={{ background: "#A9C9EE", color: "#3A1747" }}
                >
                  {STATUS_GROUP[d.status] === "completed" ? (
                    <CheckCircle2 className="h-5 w-5" />
                  ) : (
                    <FileSignature className="h-5 w-5" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="break-words font-semibold">{d.name}</p>
                    <DocumentStatusBadge status={d.status} />
                    {!d.signatureRequired && (
                      <span className="text-[11px] text-muted-foreground">
                        {t("documents.b6.row.informOnly")}
                      </span>
                    )}
                    {legacy && (
                      <span className="text-[11px] text-muted-foreground">
                        {t("documents.b6.row.legacy")}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {d.recipient} · {docCategoryLabelBySlug(d.category, t)} ·{" "}
                    {t("documents.row.sent", { date: d.sentAt })}
                    {d.dueDate && <> · {t("documents.row.due", { date: d.dueDate })}</>}
                  </p>
                  <p className="mt-0.5 break-all text-xs text-muted-foreground">
                    {email
                      ? t("documents.b6.row.sentTo", { email })
                      : t("documents.b6.row.noEmail")}
                    {d.signatureRequired && d.storedStatus === "pending" && (
                      <>
                        {" · "}
                        {d.viewedAt
                          ? t("documents.b6.row.viewed")
                          : t("documents.b6.row.notViewed")}
                      </>
                    )}
                    {d.storedStatus === "pending" && d.linkExpiresAt && (
                      <>
                        {" · "}
                        {t("documents.b6.row.linkExpires", {
                          date: formatDateTime(d.linkExpiresAt, lang),
                        })}
                      </>
                    )}
                    {d.signedAt && <> · {t("documents.b6.row.signedAt", { date: d.signedAt })}</>}
                    {d.declinedAt && (
                      <>
                        {" · "}
                        {t("documents.b6.row.declinedAt", {
                          date: formatDateTime(d.declinedAt, lang),
                        })}
                      </>
                    )}
                    {d.remindedAt && d.storedStatus === "pending" && (
                      <>
                        {" · "}
                        {t("documents.row.reminded", {
                          date: formatDateTime(d.remindedAt, lang),
                        })}
                      </>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5"
                    onClick={() => setDetailId(d.id)}
                  >
                    <Eye className="h-3.5 w-3.5" /> {t("documents.b6.actions.details")}
                  </Button>
                  <RecipientActions
                    row={d}
                    perms={perms}
                    busy={busy.has(d.id)}
                    handlers={handlers}
                  />
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {openGen && <GenerateDocumentDialog open={openGen} onOpenChange={setOpenGen} />}
      <SendDocumentDialog
        open={openNew && perms.canEdit}
        onOpenChange={setOpenNew}
        actions={actions}
        people={active}
      />
      <RecipientDetailDialog
        row={detail}
        onOpenChange={(v) => !v && setDetailId(null)}
        perms={perms}
        busy={detail ? busy.has(detail.id) : false}
        handlers={handlers}
      />
      <OfflineSignDialog
        row={offline && perms.canOffline ? offline : null}
        onOpenChange={(v) => !v && setOfflineId(null)}
        onSave={actions.markSignedOffline}
      />
    </div>
  );
}

function KpiCard({
  icon,
  label,
  value,
  tint,
  fg,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  tint: string;
  fg: string;
}) {
  return (
    <Card className="flex items-center gap-3 p-4">
      <div
        className="grid h-10 w-10 place-items-center rounded-md"
        style={{ background: tint, color: fg }}
      >
        {icon}
      </div>
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </p>
        <p className="text-2xl font-bold">{value}</p>
      </div>
    </Card>
  );
}

function TabPill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
        active
          ? "bg-primary text-primary-foreground"
          : "bg-muted text-muted-foreground hover:bg-muted/70"
      }`}
    >
      {children}
    </button>
  );
}
