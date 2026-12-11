import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, FileSignature, Info, Search, Send, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DateInput } from "@/components/date-input";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/ui/required-mark";
import { dateBoundsError } from "@/lib/date-bounds";
import { Textarea } from "@/components/ui/textarea";
import {
  DOC_CATEGORY_SLUGS,
  docCategoryLabelBySlug,
  type DocCategorySlug,
} from "@/lib/doc-categories";
import { documentErrorKey } from "@/lib/documents/errors";
import type {
  CreateDocumentInput,
  DocumentActions,
  SendForSignatureInput,
} from "@/lib/documents/hooks";
import { linkDaysFor } from "@/lib/documents/status";
import { DOCUMENT_FILE_TYPES, acceptAttr, precheckFile } from "@/lib/files/limits";
import type { FileErrorCode } from "@/lib/files/types";
import { useT } from "@/lib/i18n";
import { useOrgToday } from "@/lib/people/hooks";
import type { PayrollPerson } from "@/lib/people/model";
import type { SignaturePreviewRow } from "@/lib/signatures/types";

/** Server limit (1..200 recipients). */
export const MAX_RECIPIENTS = 200;

type Mode = "conformity" | "inform";

type Preview =
  | { state: "idle" | "loading" | "error" }
  | { state: "ready"; rows: SignaturePreviewRow[] };

export function SendDocumentDialog({
  open,
  onOpenChange,
  actions,
  people,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  actions: Pick<DocumentActions, "create" | "preview" | "sendForSignature">;
  /** Active people of the organization; recipients are their employee uuids. */
  people: readonly PayrollPerson[];
}) {
  const { t } = useT();
  const today = useOrgToday();
  const [mode, setMode] = useState<Mode>("conformity");
  const [step, setStep] = useState(1);
  const [fileName, setFileName] = useState("");
  const [file, setFile] = useState<File | undefined>();
  const [fileError, setFileError] = useState<FileErrorCode | null>(null);
  const [docType, setDocType] = useState<DocCategorySlug>("employment");
  const [recipients, setRecipients] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [preview, setPreview] = useState<Preview>({ state: "idle" });

  useEffect(() => {
    if (open) {
      setMode("conformity");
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
      setPreview({ state: "idle" });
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

  const conformity = mode === "conformity";
  const tooMany = recipients.length > MAX_RECIPIENTS;
  const pastDue = dateBoundsError(dueDate, { min: today, required: false }) !== null;
  const fileOk = conformity ? !!file : true;

  const previewRows = preview.state === "ready" ? preview.rows : [];
  const withoutEmail = previewRows.filter((r) => !r.hasEmail).map((r) => r.employeeId);
  const personal = previewRows.filter((r) => r.hasEmail && r.usesPersonal).map((r) => r.employeeId);
  const finalRecipients = conformity
    ? recipients.filter((id) => !withoutEmail.includes(id))
    : recipients;

  const runPreview = async (ids: string[]) => {
    setPreview({ state: "loading" });
    try {
      const rows = await actions.preview(ids);
      setPreview({ state: "ready", rows });
    } catch {
      setPreview({ state: "error" });
    }
  };

  const goNext = () => {
    if (step === 2 && conformity) void runPreview(recipients);
    setStep((s) => s + 1);
  };

  const canNext =
    (step === 1 && !!fileName.trim() && !fileError && fileOk) ||
    (step === 2 && recipients.length > 0 && !tooMany);
  const canSend =
    !sending &&
    !pastDue &&
    finalRecipients.length > 0 &&
    (!conformity || (preview.state === "ready" && !!file));

  const submit = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      let count: number;
      if (conformity && file) {
        const input: SendForSignatureInput = {
          name: fileName.trim(),
          category: docType,
          recipientIds: finalRecipients,
          dueDate: dueDate || undefined,
          message: message.trim() || undefined,
          expiresInDays: linkDaysFor(dueDate || undefined, today),
          file,
        };
        ({ count } = await actions.sendForSignature(input));
        toast.success(
          count === 1
            ? t("documents.b6.toast.sentOne", { name: nameOf(finalRecipients[0]) })
            : t("documents.b6.toast.sentMany", { total: count }),
        );
      } else {
        const input: CreateDocumentInput = {
          name: fileName.trim(),
          category: docType,
          recipientIds: finalRecipients,
          dueDate: dueDate || undefined,
          message: message.trim() || undefined,
          file,
        };
        await actions.create(input);
        toast.success(t("documents.b6.toast.informed"));
      }
      onOpenChange(false);
    } catch (err) {
      toast.error(t(documentErrorKey(err)));
      setSending(false);
    }
  };

  const label = "text-[11px] font-semibold uppercase tracking-wider text-muted-foreground";
  const names = (ids: string[]) => ids.map(nameOf).join(", ");

  return (
    <Dialog open={open} onOpenChange={(v) => !sending && onOpenChange(v)}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 uppercase tracking-tight">
            <FileSignature className="h-5 w-5" />{" "}
            {conformity
              ? t("documents.b6.wizard.title", { step })
              : t("documents.b6.wizard.informTitle", { step })}
          </DialogTitle>
          <DialogDescription>
            {step === 1 && t("documents.b6.wizard.step1")}
            {step === 2 && t("documents.b6.wizard.step2", { max: MAX_RECIPIENTS })}
            {step === 3 && t("documents.b6.wizard.step3")}
          </DialogDescription>
        </DialogHeader>

        {step === 1 && (
          <div className="space-y-4">
            <fieldset className="space-y-2">
              <legend className={label}>{t("documents.b6.wizard.mode")}</legend>
              {(["conformity", "inform"] as const).map((m) => (
                <label
                  key={m}
                  className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 hover:bg-muted/40"
                >
                  <input
                    type="radio"
                    name="send-mode"
                    className="mt-1"
                    checked={mode === m}
                    onChange={() => setMode(m)}
                  />
                  <span>
                    <span className="block text-sm font-medium">
                      {m === "conformity"
                        ? t("documents.b6.wizard.modeConformity")
                        : t("documents.b6.wizard.modeInform")}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {m === "conformity"
                        ? t("documents.b6.wizard.modeConformityHint")
                        : t("documents.b6.wizard.modeInformHint")}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>
            <div className="space-y-2">
              <label htmlFor="send-pdf" className={label}>
                {t("documents.wizard.uploadPdf")}
                {conformity && <RequiredMark />}
              </label>
              <Input
                id="send-pdf"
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
              {conformity && !file && !fileError && (
                <p className="text-xs text-muted-foreground">
                  {t("documents.b6.wizard.pdfRequired")}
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
                <label htmlFor="send-name" className={label}>
                  {t("documents.wizard.documentName")}
                  <RequiredMark />
                </label>
                <Input
                  id="send-name"
                  value={fileName}
                  maxLength={200}
                  onChange={(e) => setFileName(e.target.value)}
                  placeholder={t("documents.wizard.documentNamePlaceholder")}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="send-category" className={label}>
                  {t("documents.wizard.category")}
                </label>
                <select
                  id="send-category"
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
              </div>
            </div>
            {conformity && (
              <p className="flex items-start gap-2 rounded-lg border border-border bg-muted/30 p-3 text-xs">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                {t("documents.b6.wizard.immutableNotice")}
              </p>
            )}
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
              {filtered.map((e) => (
                <label
                  key={e.id}
                  className="flex cursor-pointer items-center gap-3 border-b border-border p-3 last:border-b-0 hover:bg-muted/40"
                >
                  <Checkbox
                    checked={recipients.includes(e.id)}
                    onCheckedChange={() => toggle(e.id)}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{e.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {e.role} · {e.dept}
                    </p>
                  </div>
                </label>
              ))}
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
                <strong className="break-words">{fileName}</strong> (
                {docCategoryLabelBySlug(docType, t)})
              </p>
              <p className="mt-1">
                <span className="text-muted-foreground">
                  {t("documents.wizard.summaryRecipients")}
                </span>{" "}
                {names(finalRecipients)}
              </p>
            </div>
            {conformity && preview.state === "loading" && (
              <p className="text-xs text-muted-foreground" role="status">
                {t("documents.b6.wizard.checking")}
              </p>
            )}
            {conformity && preview.state === "error" && (
              <div className="flex items-center gap-2 text-xs text-destructive" role="alert">
                {t("documents.b6.wizard.checkFailed")}
                <Button size="sm" variant="outline" onClick={() => void runPreview(recipients)}>
                  {t("documents.state.retry")}
                </Button>
              </div>
            )}
            {conformity && preview.state === "ready" && withoutEmail.length > 0 && (
              <p className="text-xs text-destructive" role="alert">
                {finalRecipients.length === 0
                  ? t("documents.b6.wizard.noneWithEmail")
                  : t("documents.b6.wizard.withoutEmail", {
                      total: withoutEmail.length,
                      names: names(withoutEmail),
                    })}
              </p>
            )}
            {conformity && preview.state === "ready" && personal.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {t("documents.b6.wizard.personalEmail", {
                  total: personal.length,
                  names: names(personal),
                })}
              </p>
            )}
            <div className="space-y-1.5">
              <label htmlFor="send-due" className={label}>
                {t("documents.wizard.dueDate")}
              </label>
              <DateInput
                id="send-due"
                min={today}
                value={dueDate}
                required={false}
                onChange={setDueDate}
              />
              {conformity && (
                <p className="text-[11px] text-muted-foreground">
                  {t("documents.b6.wizard.linkValidity", {
                    days: linkDaysFor(dueDate || undefined, today),
                  })}{" "}
                  {t("documents.b6.wizard.linkValidityHint")}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <label htmlFor="send-message" className={label}>
                {t("documents.wizard.message")}
              </label>
              <Textarea
                id="send-message"
                rows={4}
                maxLength={2000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={t("documents.wizard.messagePlaceholder")}
              />
            </div>
            {conformity && (
              <p className="flex items-start gap-2 text-xs text-muted-foreground">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                {t("documents.b6.wizard.immutableNotice")}
              </p>
            )}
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
            <Button className="gap-1.5" disabled={!canNext} onClick={goNext}>
              {t("documents.actions.next")} <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button
              className="gap-1.5 font-semibold uppercase"
              disabled={!canSend}
              onClick={() => void submit()}
            >
              <Send className="h-4 w-4" />{" "}
              {sending
                ? t("documents.wizardB3.sending")
                : conformity
                  ? t("documents.b6.wizard.send")
                  : t("documents.b6.wizard.sendInform")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
