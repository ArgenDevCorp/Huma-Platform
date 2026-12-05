import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { PageTitle } from "@/components/page-title";
import type React from "react";
import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  FileText,
  Plus,
  Upload,
  FileSignature,
  Send,
  Eye,
  Download,
  Bell,
  X,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Search,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";
import {
  DOC_CATEGORY_SLUGS,
  docCategoryLabelBySlug,
  type DocCategorySlug,
} from "@/lib/doc-categories";
import { notify } from "@/lib/notification-store";
import { useActiveOrg, useModuleAccess, useOrgToday, usePayrollModel } from "@/lib/people/hooks";
import type { PayrollPerson } from "@/lib/people/model";
import { accessQueryOptions } from "@/lib/people/queries";
import {
  useDocumentActions,
  useDocuments,
  useDocumentsState,
  type CreateDocumentInput,
} from "@/lib/documents/hooks";
import { FileActionError } from "@/lib/files/hooks";
import { DOCUMENT_FILE_TYPES, acceptAttr, precheckFile } from "@/lib/files/limits";
import { documentsKeys, documentsQueryOptions } from "@/lib/files/queries";
import type { DocumentRow, DocumentStatus, FileErrorCode } from "@/lib/files/types";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { translate, useT } from "@/lib/i18n";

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

type DocStatus = DocumentStatus;

/** Server limit of `create_document` (1..200 recipients). */
const MAX_RECIPIENTS = 200;

const errorCode = (error: unknown): FileErrorCode =>
  error instanceof FileActionError ? error.code : "failed";

const STATUS_LABEL_KEY = {
  pending: "documents.status.pendingLong",
  signed: "documents.status.signed",
  expired: "documents.status.expired",
  cancelled: "documents.status.cancelled",
} as const satisfies Record<DocStatus, string>;

function StatusBadge({ s }: { s: DocStatus }) {
  const { t } = useT();
  const map: Record<DocStatus, { bg: string; fg: string; icon: React.ReactNode; label: string }> = {
    pending: {
      bg: "#E8FD65",
      fg: "#3A1747",
      icon: <Clock className="h-3 w-3" />,
      label: t("documents.status.pending"),
    },
    signed: {
      bg: "#A9C9EE",
      fg: "#3A1747",
      icon: <CheckCircle2 className="h-3 w-3" />,
      label: t("documents.status.signed"),
    },
    expired: {
      bg: "#FF9EC7",
      fg: "#3A1747",
      icon: <AlertTriangle className="h-3 w-3" />,
      label: t("documents.status.expired"),
    },
    cancelled: {
      bg: "#EFEDE4",
      fg: "#6E5A78",
      icon: <X className="h-3 w-3" />,
      label: t("documents.status.cancelled"),
    },
  };
  const c = map[s];
  return (
    <span
      className="inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-[11px] font-semibold"
      style={{ background: c.bg, color: c.fg }}
    >
      {c.icon} {c.label}
    </span>
  );
}

function DocumentsPage() {
  const { t } = useT();
  // Same rule as the server: listing needs documents:view.
  if (useModuleAccess().documents === "none")
    return (
      <div className="space-y-6">
        <PageTitle>{t("documents.title")}</PageTitle>
        <Card className="p-8 text-center text-muted-foreground">{t("documents.noAccess")}</Card>
      </div>
    );
  return <DocumentsContent />;
}

function DocumentsContent() {
  const { t, lang } = useT();
  const docs = useDocuments();
  const { isLoading, error } = useDocumentsState();
  const actions = useDocumentActions();
  const queryClient = useQueryClient();
  const { orgId } = useActiveOrg();
  const [tab, setTab] = useState<"pending" | "signed">("pending");
  const [openNew, setOpenNew] = useState(false);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | DocCategorySlug>("all");
  // Recipient ids with an action in flight (prevents double submits).
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());

  const kpis = useMemo(() => {
    const total = docs.length;
    const pending = docs.filter((d) => d.status === "pending").length;
    const signed = docs.filter((d) => d.status === "signed").length;
    const expired = docs.filter((d) => d.status === "expired").length;
    return { total, pending, signed, expired };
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
    return okQ && okT;
  };
  const pendingList = docs.filter((d) => d.status !== "signed").filter(matches);
  const signedList = docs.filter((d) => d.status === "signed").filter(matches);

  const [preview, setPreview] = useState<DocumentRow | null>(null);
  const { active } = usePayrollModel();
  // Sending, reminding, cancelling and signing need edit on the documents module (server:
  // documents:edit); listing and downloading need view.
  const canEdit = useModuleAccess().documents === "edit";

  const run = async (id: string, action: () => Promise<void>) => {
    if (busy.has(id)) return;
    setBusy((prev) => new Set(prev).add(id));
    try {
      await action();
    } catch (err) {
      toast.error(t(`files.errors.${errorCode(err)}`));
    } finally {
      setBusy((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  // The reminder opens in Gmail ready to send, like in Templates; then the server records it.
  const resend = (d: DocumentRow) => {
    const to = d.recipientEmail;
    const first = d.recipient.split(" ")[0];
    const due = d.dueDate
      ? t("documents.reminder.dueSuffix", { date: d.dueDate.split("-").reverse().join("/") })
      : "";
    const subject = t("documents.reminder.subject", { name: d.name.replace(/\.pdf$/i, "") });
    const body = t("documents.reminder.body", { first, name: d.name, due });
    // Opened synchronously inside the click so popup blockers allow it.
    window.open(
      `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
      "_blank",
      "noopener",
    );
    void run(d.id, async () => {
      await actions.remind(d.id);
      toast.success(t("documents.reminder.toastTitle", { name: d.recipient }), {
        description: to
          ? t("documents.reminder.toastTo", { email: to })
          : t("documents.reminder.toastNoEmail"),
      });
    });
  };
  const download = (d: DocumentRow) => run(d.id, () => actions.download(d.id));
  const cancel = (d: DocumentRow) =>
    run(d.id, async () => {
      await actions.cancel(d.id);
    });
  const markSigned = (d: DocumentRow) =>
    run(d.id, async () => {
      // The server files the signed document in the employee record in the same transaction.
      await actions.markSigned(d.id);
      notify.signed(d.recipient, d.name);
    });

  const retry = () => void queryClient.invalidateQueries({ queryKey: documentsKeys.all(orgId) });
  // A failed background refetch keeps showing the rows already loaded.
  const failed = !isLoading && !!error && docs.length === 0;
  const ready = !isLoading && !failed;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <PageTitle>{t("documents.title")}</PageTitle>
          <p className="text-sm text-muted-foreground">{t("documents.subtitle")}</p>
        </div>
        {canEdit && (
          <Button className="gap-1.5 uppercase font-semibold" onClick={() => setOpenNew(true)}>
            <Plus className="h-4 w-4" /> {t("documents.newDocument")}
          </Button>
        )}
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
          label={t("documents.kpi.pending")}
          value={kpis.pending}
          tint="#E8FD65"
          fg="#3A1747"
        />
        <KpiCard
          icon={<CheckCircle2 className="h-4 w-4" />}
          label={t("documents.kpi.signed")}
          value={kpis.signed}
          tint="#A9C9EE"
          fg="#3A1747"
        />
        <KpiCard
          icon={<AlertTriangle className="h-4 w-4" />}
          label={t("documents.kpi.expired")}
          value={kpis.expired}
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
      </Card>

      <div className="flex flex-wrap gap-2">
        <TabPill active={tab === "pending"} onClick={() => setTab("pending")}>
          {t("documents.tabs.pending", { count: pendingList.length })}
        </TabPill>
        <TabPill active={tab === "signed"} onClick={() => setTab("signed")}>
          {t("documents.tabs.signed", { count: signedList.length })}
        </TabPill>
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

      {ready && tab === "pending" && (
        <div className="space-y-3">
          {pendingList.length === 0 && (
            <Card className="p-8 text-center text-sm text-muted-foreground">
              {t("documents.empty.pending")}
            </Card>
          )}
          {pendingList.map((d) => {
            const isBusy = busy.has(d.id);
            // Stored status pending (shown as pending or expired): the server accepts
            // remind, cancel and sign only from here.
            const open = d.storedStatus === "pending";
            return (
              <Card key={d.id} className="flex flex-wrap items-start gap-4 p-5">
                <div
                  className="grid h-11 w-11 place-items-center rounded-xl"
                  style={{ background: "#A9C9EE", color: "#3A1747" }}
                >
                  <FileSignature className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">{d.name}</p>
                    <StatusBadge s={d.status} />
                  </div>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {d.recipient} · {docCategoryLabelBySlug(d.category, t)} ·{" "}
                    {t("documents.row.sent", { date: d.sentAt })}
                    {d.dueDate && <> · {t("documents.row.due", { date: d.dueDate })}</>}
                    {d.remindedAt && (
                      <>
                        {" "}
                        ·{" "}
                        {t("documents.row.reminded", {
                          date: new Date(d.remindedAt).toLocaleDateString(
                            lang === "en" ? "en-US" : "es-AR",
                          ),
                        })}
                      </>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {canEdit && d.status === "pending" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5"
                      disabled={isBusy}
                      onClick={() => resend(d)}
                    >
                      <Bell className="h-3.5 w-3.5" /> {t("documents.actions.resend")}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5"
                    onClick={() => setPreview(d)}
                  >
                    <Eye className="h-3.5 w-3.5" /> {t("documents.actions.viewDocument")}
                  </Button>
                  {canEdit && open && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="gap-1.5 text-destructive"
                      disabled={isBusy}
                      onClick={() => void cancel(d)}
                    >
                      <X className="h-3.5 w-3.5" /> {t("documents.actions.cancel")}
                    </Button>
                  )}
                  {canEdit && open && (
                    <Button
                      size="sm"
                      className="gap-1.5"
                      disabled={isBusy}
                      onClick={() => void markSigned(d)}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> {t("documents.actions.markSigned")}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {ready && tab === "signed" && (
        <div className="space-y-3">
          {signedList.length === 0 && (
            <Card className="p-8 text-center text-sm text-muted-foreground">
              {t("documents.empty.signed")}
            </Card>
          )}
          {signedList.map((d) => (
            <Card key={d.id} className="flex flex-wrap items-start gap-4 p-5">
              <div
                className="grid h-11 w-11 place-items-center rounded-xl"
                style={{ background: "#A9C9EE", color: "#3A1747" }}
              >
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{d.name}</p>
                  <StatusBadge s={d.status} />
                </div>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {d.recipient} · {t("documents.row.signed", { date: d.signedAt ?? "" })} ·{" "}
                  {t("documents.row.filedIn", { category: docCategoryLabelBySlug(d.category, t) })}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  onClick={() => setPreview(d)}
                >
                  <Eye className="h-3.5 w-3.5" /> {t("documents.actions.view")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  disabled={!d.hasFile || busy.has(d.id)}
                  title={d.hasFile ? undefined : t("documents.noFileToDownload")}
                  onClick={() => void download(d)}
                >
                  <Download className="h-3.5 w-3.5" /> {t("documents.actions.download")}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <NewDocumentDialog
        open={openNew && canEdit}
        onOpenChange={setOpenNew}
        onCreate={actions.create}
        people={active}
      />
      <Dialog open={!!preview} onOpenChange={(v) => !v && setPreview(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{preview?.name}</DialogTitle>
            <DialogDescription>
              {preview?.hasFile ? t("documents.detail.withFile") : t("documents.detail.noFile")}
            </DialogDescription>
          </DialogHeader>
          {preview && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">{t("documents.preview.recipient")}</dt>
              <dd>{preview.recipient}</dd>
              <dt className="text-muted-foreground">{t("documents.preview.type")}</dt>
              <dd>{docCategoryLabelBySlug(preview.category, t)}</dd>
              <dt className="text-muted-foreground">{t("documents.preview.status")}</dt>
              <dd>{t(STATUS_LABEL_KEY[preview.status])}</dd>
              <dt className="text-muted-foreground">{t("documents.preview.sent")}</dt>
              <dd>{preview.sentAt}</dd>
              {preview.dueDate && (
                <>
                  <dt className="text-muted-foreground">{t("documents.preview.due")}</dt>
                  <dd>{preview.dueDate}</dd>
                </>
              )}
              {preview.signedAt && (
                <>
                  <dt className="text-muted-foreground">{t("documents.preview.signed")}</dt>
                  <dd>{preview.signedAt}</dd>
                </>
              )}
              {preview.message && (
                <>
                  <dt className="text-muted-foreground">{t("documents.preview.message")}</dt>
                  <dd className="whitespace-pre-wrap break-words">{preview.message}</dd>
                </>
              )}
            </dl>
          )}
          {preview?.hasFile && (
            <p className="text-xs text-muted-foreground">{t("files.download.notScanned")}</p>
          )}
          <DialogFooter className="flex-wrap gap-2">
            {preview?.hasFile && (
              <Button
                variant="outline"
                className="gap-1.5"
                disabled={busy.has(preview.id)}
                onClick={() => void download(preview)}
              >
                <Download className="h-4 w-4" />{" "}
                {busy.has(preview.id)
                  ? t("files.download.downloading")
                  : t("documents.actions.download")}
              </Button>
            )}
            <Button variant="outline" onClick={() => setPreview(null)}>
              {t("documents.actions.close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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

function NewDocumentDialog({
  open,
  onOpenChange,
  onCreate,
  people,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCreate: (input: CreateDocumentInput) => Promise<{ documentId: string; count: number }>;
  /** Active people of the organization; recipients are their employee uuids. */
  people: readonly PayrollPerson[];
}) {
  const { t } = useT();
  const today = useOrgToday();
  const [step, setStep] = useState(1);
  const [fileName, setFileName] = useState("");
  const [file, setFile] = useState<File | undefined>();
  const [fileError, setFileError] = useState<FileErrorCode | null>(null);
  const [docType, setDocType] = useState<DocCategorySlug>("employment");
  // Employee uuids.
  const [recipients, setRecipients] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (open) {
      setStep(1);
      setFileName("");
      setFile(undefined);
      setFileError(null);
      setDocType("employment");
      setRecipients([]);
      setQ("");
      setDueDate("");
      setMessage("");
      setSending(false);
    }
  }, [open]);

  const nameById = useMemo(() => new Map(people.map((p) => [p.id, p.name])), [people]);
  const nameOf = (id: string) => nameById.get(id) ?? "";

  const filtered = people.filter((e) => {
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return [e.name, e.dept, e.role].join(" ").toLowerCase().includes(s);
  });

  const toggle = (id: string) =>
    setRecipients((prev) => (prev.includes(id) ? prev.filter((n) => n !== id) : [...prev, id]));

  const tooMany = recipients.length > MAX_RECIPIENTS;
  const pastDue = !!dueDate && dueDate < today;
  const canNext =
    (step === 1 && !!fileName.trim() && !fileError) ||
    (step === 2 && recipients.length > 0 && !tooMany) ||
    step === 3;

  const submit = async () => {
    if (sending || pastDue) return;
    setSending(true);
    try {
      const { count } = await onCreate({
        name: fileName.trim(),
        category: docType,
        recipientIds: recipients,
        dueDate: dueDate || undefined,
        message: message.trim() || undefined,
        file,
      });
      toast.success(
        count === 1
          ? t("documents.toast.sentOne", { name: nameOf(recipients[0]) })
          : t("documents.toast.sentMany", { count }),
      );
      onOpenChange(false);
    } catch (err) {
      toast.error(t(`files.errors.${errorCode(err)}`));
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !sending && onOpenChange(v)}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="uppercase tracking-tight flex items-center gap-2">
            <FileSignature className="h-5 w-5" /> {t("documents.wizard.title", { step })}
          </DialogTitle>
          <DialogDescription>
            {step === 1 && t("documents.wizard.step1")}
            {step === 2 && t("documents.wizard.step2")}
            {step === 3 && t("documents.wizard.step3")}
          </DialogDescription>
        </DialogHeader>

        {step === 1 && (
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t("documents.wizard.uploadPdf")}
              </label>
              <Input
                type="file"
                accept={acceptAttr(DOCUMENT_FILE_TYPES)}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  const err = f ? precheckFile(f, DOCUMENT_FILE_TYPES) : null;
                  setFileError(err);
                  setFile(f && !err ? f : undefined);
                  if (f && !err) setFileName(f.name.slice(0, 200));
                }}
              />
              <p className="text-[11px] text-muted-foreground">
                {t("files.hints.documentTypes")} · {t("files.hints.maxSize")}
              </p>
              {fileError && (
                <p className="text-xs text-destructive" role="alert">
                  {t(`files.errors.${fileError}`)}
                </p>
              )}
              {file && (
                <p className="text-xs text-muted-foreground">
                  {t("documents.wizard.selected", { name: file.name })}
                </p>
              )}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("documents.wizard.documentName")}
                </label>
                <Input
                  value={fileName}
                  maxLength={200}
                  onChange={(e) => setFileName(e.target.value)}
                  placeholder={t("documents.wizard.documentNamePlaceholder")}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("documents.wizard.category")}
                </label>
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as DocCategorySlug)}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                >
                  {DOC_CATEGORY_SLUGS.map((c) => (
                    <option key={c} value={c}>
                      {docCategoryLabelBySlug(c, t)}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-muted-foreground">
                  {t("documents.wizard.categoryHint")}
                </p>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t("documents.wizard.searchPlaceholder")}
                className="pl-9"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                {t("documents.wizard.selectedCount", { count: recipients.length })}
              </p>
              <div className="flex gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setRecipients(
                      Array.from(new Set([...recipients, ...filtered.map((e) => e.id)])),
                    )
                  }
                >
                  {t("documents.wizard.selectAll")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setRecipients([])}>
                  {t("documents.wizard.clear")}
                </Button>
              </div>
            </div>
            {tooMany && (
              <p className="text-xs text-destructive" role="alert">
                {t("documents.wizardB3.tooManyRecipients", { max: MAX_RECIPIENTS })}
              </p>
            )}
            <div className="max-h-72 overflow-y-auto rounded-lg border border-border">
              {filtered.map((e) => {
                const checked = recipients.includes(e.id);
                return (
                  <label
                    key={e.id}
                    className="flex cursor-pointer items-center gap-3 border-b border-border p-3 last:border-b-0 hover:bg-muted/40"
                  >
                    <Checkbox checked={checked} onCheckedChange={() => toggle(e.id)} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{e.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {e.role} · {e.dept}
                      </p>
                    </div>
                  </label>
                );
              })}
              {filtered.length === 0 && (
                <p className="p-4 text-center text-xs text-muted-foreground">
                  {people.length === 0
                    ? t("documents.wizard.noRecipients")
                    : t("documents.wizard.noResults")}
                </p>
              )}
            </div>
            {recipients.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {recipients.map((id) => (
                  <Badge key={id} variant="secondary" className="gap-1">
                    {nameOf(id)}
                    <button type="button" onClick={() => toggle(id)}>
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm">
              <p>
                <span className="text-muted-foreground">
                  {t("documents.wizard.summaryDocument")}
                </span>{" "}
                <strong>{fileName}</strong> ({docCategoryLabelBySlug(docType, t)})
              </p>
              <p className="mt-1">
                <span className="text-muted-foreground">
                  {t("documents.wizard.summaryRecipients")}
                </span>{" "}
                {recipients.map(nameOf).join(", ")}
              </p>
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t("documents.wizard.dueDate")}
              </label>
              <Input
                type="date"
                min={today}
                value={dueDate}
                aria-invalid={pastDue || undefined}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t("documents.wizard.message")}
              </label>
              <Textarea
                rows={4}
                maxLength={2000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={t("documents.wizard.messagePlaceholder")}
              />
            </div>
          </div>
        )}

        <DialogFooter className="flex-wrap gap-2">
          {step > 1 && (
            <Button
              variant="ghost"
              className="gap-1.5"
              disabled={sending}
              onClick={() => setStep((s) => s - 1)}
            >
              <ArrowLeft className="h-4 w-4" /> {t("documents.actions.back")}
            </Button>
          )}
          <Button variant="ghost" disabled={sending} onClick={() => onOpenChange(false)}>
            {t("documents.actions.cancel")}
          </Button>
          {step < 3 ? (
            <Button className="gap-1.5" disabled={!canNext} onClick={() => setStep((s) => s + 1)}>
              {t("documents.actions.next")} <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button
              className="gap-1.5 uppercase font-semibold"
              disabled={sending || pastDue}
              onClick={() => void submit()}
            >
              <Send className="h-4 w-4" />{" "}
              {sending ? t("documents.wizardB3.sending") : t("documents.actions.sendForSignature")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
