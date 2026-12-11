/**
 * Payslip upload wizard (B15 T6, decisions 1 to 25): batch details → file → review → upload →
 * confirmation. The big file is analyzed in this browser and never reaches the server; only
 * identifiers (to match) and each separated payslip (≤ 10 MiB) travel. Desktop only.
 */
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, FileUp, Loader2, Pause, Play } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DateInput } from "@/components/date-input";
import { Input } from "@/components/ui/input";
import { RequiredLegend } from "@/components/ui/required-mark";
import { dateBoundsError } from "@/lib/date-bounds";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/i18n";
import { useActiveOrg, useOrgToday } from "@/lib/people/hooks";
import { useSettingsGroups } from "@/lib/settings/hooks";
import {
  createPayslipBatchFn,
  getPayslipBatchFn,
  listAllPayslipItemsFn,
  listPayslipEmployeesFn,
  matchPayslipItemsFn,
  removePayslipItemFn,
  sendPayslipBatchFn,
  uploadPayslipItemFn,
} from "@/lib/payslips.functions";
import { payslipErrorKey } from "@/lib/payslips/hooks";
import { MATCH_CHUNK, UPLOAD_CONCURRENCY, WIZARD_MIN_WIDTH } from "@/lib/payslips/limits";
import { payslipSettingsQueryOptions } from "@/lib/payslips/queries";
import {
  PAYSLIP_BATCH_KINDS,
  payslipErrorCode,
  type PayslipBatch,
  type PayslipBatchKind,
  type PayslipEmployeeOption,
  type PayslipItemRow,
  type PayslipMatchMethod,
} from "@/lib/payslips/types";
import { PayslipClientError } from "@/lib/payslips/client/types";
import { toFormData } from "@/lib/files/to-form-data";
import {
  analyzeFiles,
  analyzeSinglePdf,
  analyzeZip,
  createSplitter,
  selfCheckBlob,
  sha256Hex,
  type Analysis,
  type DraftItem,
} from "./analyze";
import { ReviewStep, type ReviewItem } from "./review-step";

type Step = "details" | "file" | "review" | "upload" | "confirm";

type Details = {
  month: string;
  kind: PayslipBatchKind;
  label: string;
  documentName: string;
  message: string;
  dueDate: string;
  escalate: boolean;
  escalateAfterDays: number;
};

function monthLabel(month: string, lang: string): string {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m) return "";
  const text = new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, 1)));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function useIsDesktop() {
  const [desktop, setDesktop] = useState(true);
  useEffect(() => {
    const check = () => setDesktop(window.innerWidth >= WIZARD_MIN_WIDTH);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);
  return desktop;
}

export function UploadWizard({
  resumeBatchId,
  onCreated,
}: {
  resumeBatchId?: string;
  /** Called with the new draft before it goes into the URL (the page keeps this wizard). */
  onCreated?: (batchId: string) => void;
}) {
  const { t, lang } = useT();
  const navigate = useNavigate();
  const { orgId } = useActiveOrg();
  const canEditCompany = useSettingsGroups({ withRecruiting: false }).byId.company.edit;
  const today = useOrgToday();
  const desktop = useIsDesktop();
  const settingsQ = useQuery(payslipSettingsQueryOptions(orgId));
  const settings = settingsQ.data?.settings;
  const taxId = settingsQ.data?.taxId ?? null;

  const [step, setStep] = useState<Step>(resumeBatchId ? "file" : "details");
  const [details, setDetails] = useState<Details>(() => {
    const month = today.slice(0, 7);
    const label = monthLabel(month, lang);
    return {
      month,
      kind: "monthly",
      label,
      documentName: t("payslips.wizard.defaultDocumentName", { label }),
      message: "",
      dueDate: "",
      escalate: false,
      escalateAfterDays: 7,
    };
  });
  const [batch, setBatch] = useState<PayslipBatch | null>(null);
  const [existing, setExisting] = useState<PayslipItemRow[]>([]);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [options, setOptions] = useState<PayslipEmployeeOption[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [manualOnly, setManualOnly] = useState(false);
  const [mismatch, setMismatch] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const uploadingRef = useRef(false);

  // Resume a draft (decision 24): details come from the batch, uploaded items are skipped.
  useEffect(() => {
    if (!resumeBatchId) return;
    let cancelled = false;
    (async () => {
      try {
        const [{ batch: b }, { rows }] = await Promise.all([
          getPayslipBatchFn({ data: { batchId: resumeBatchId } }),
          listAllPayslipItemsFn({ data: { batchId: resumeBatchId } }),
        ]);
        if (cancelled) return;
        setBatch(b);
        setExisting(rows);
      } catch (error) {
        if (!cancelled) setNotice(t(payslipErrorKey(error)));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [resumeBatchId, t]);

  // Closing the tab in the middle of the upload asks first.
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      if (!uploadingRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, []);

  const period = batch?.period ?? `${details.month}-01`;
  const uploadedEmployees = useMemo(
    () =>
      new Set(
        existing
          .filter((r) => ["ready", "dispatched", "failed"].includes(r.itemStatus))
          .map((r) => r.employeeId),
      ),
    [existing],
  );

  if (!desktop) {
    return (
      <Card role="alert" className="p-8 text-center text-muted-foreground">
        {t("payslips.wizard.desktopOnly")}
      </Card>
    );
  }
  if (settingsQ.isLoading) return <Loader2 className="mx-auto size-6 animate-spin" />;
  if (settingsQ.data && !settingsQ.data.enabled) {
    return (
      <Card role="alert" className="p-8 text-center text-muted-foreground">
        {t("payslips.errors.feature_disabled")}
      </Card>
    );
  }
  if (settingsQ.data && !taxId) {
    return (
      <Card role="alert" className="space-y-3 p-8 text-center">
        <p>{t("payslips.wizard.taxIdMissing")}</p>
        {/* The CUIT is in Ajustes → Empresa, which only owners and admins open. */}
        {canEditCompany ? (
          <Button asChild variant="outline">
            <Link to="/dashboard/settings/company" hash="fiscal">
              {t("payslips.wizard.goToSettings")}
            </Link>
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">{t("payslips.wizard.taxIdMissingMember")}</p>
        )}
      </Card>
    );
  }

  // -------------------------------------------------------------------------
  // File analysis + match
  // -------------------------------------------------------------------------
  const runMatch = async (draft: DraftItem[], forPeriod: string): Promise<ReviewItem[]> => {
    const base: ReviewItem[] = draft.map((d) => ({
      ...d,
      employee: null,
      method: null,
      status: d.reason ? "ambiguous" : "unassigned",
      why: d.reason ?? (d.cuil || d.fileNumber !== null ? "not_found" : "no_identifier"),
      warnings: [],
      excluded: false,
      uploaded: false,
      uploadError: null,
    }));
    const toMatch = base.filter((b) => b.cuil || b.fileNumber !== null);
    const results = new Map<
      string,
      Awaited<ReturnType<typeof matchPayslipItemsFn>>["results"][number]
    >();
    try {
      for (let i = 0; i < toMatch.length; i += MATCH_CHUNK) {
        const chunk = toMatch.slice(i, i + MATCH_CHUNK);
        const res = await matchPayslipItemsFn({
          data: {
            period: forPeriod,
            items: chunk.map((c) => ({ key: c.key, cuil: c.cuil, fileNumber: c.fileNumber })),
          },
        });
        for (const r of res.results) results.set(r.key, r);
        if (res.fallbackTruncated) setNotice(t("payslips.wizard.fallbackTruncated"));
        setProgress({ done: Math.min(i + MATCH_CHUNK, toMatch.length), total: toMatch.length });
      }
    } catch (error) {
      if (payslipErrorCode(error) === "encryption_unavailable") {
        setManualOnly(true);
        return base;
      }
      throw error;
    }
    return base.map((b) => {
      const r = results.get(b.key);
      if (!r) return b;
      const d = r.decision;
      if (d.status === "matched") {
        return {
          ...b,
          employee: d.candidate,
          method: d.method,
          status: b.reason ? "ambiguous" : "assigned",
          why: b.reason,
          warnings: d.warnings,
        };
      }
      return {
        ...b,
        employee: d.candidate,
        status: b.reason ? "ambiguous" : d.status,
        why: b.reason ?? d.reason,
      };
    });
  };

  const onFiles = async (kind: "split_pdf" | "zip" | "files", files: File[]) => {
    if (files.length === 0 || !settings) return;
    setNotice(null);
    setBusy("analyze");
    setProgress(null);
    try {
      const opts = {
        taxId,
        fileNumberLabels: settings.matchByFileNumber ? settings.fileNumberLabels : null,
        onProgress: (done: number, total: number) => setProgress({ done, total }),
      };
      const result =
        kind === "split_pdf"
          ? await analyzeSinglePdf(files[0], opts)
          : kind === "zip"
            ? await analyzeZip(files[0], opts)
            : await analyzeFiles(files, opts);
      if (result.sourceKind === "split_pdf" && result.sourceSigned) {
        setNotice(t("payslips.wizard.signedPdf"));
        return;
      }
      if (result.items.length === 0) {
        setNotice(t("payslips.wizard.noPdf"));
        return;
      }
      // Decision 24: another file than the one this draft came from.
      if (batch) {
        const uploadedShas = existing.map((r) => r.fileSha256).filter(Boolean) as string[];
        const sameSingle =
          result.sourceKind === "split_pdf" &&
          batch.sourceSha256 !== null &&
          batch.sourceSha256 === result.sourceSha256;
        const entryShas = new Set(result.items.map((i) => i.sha256));
        const sameEntries =
          result.sourceKind !== "split_pdf" && uploadedShas.every((s) => entryShas.has(s));
        const differs =
          result.sourceKind !== batch.sourceKind ||
          (result.sourceKind === "split_pdf" ? !sameSingle : !sameEntries);
        if (differs && existing.some((r) => r.itemStatus === "ready")) {
          setMismatch(true);
          setAnalysis(result);
          return;
        }
      }
      await continueWith(result);
    } catch (error) {
      const code = error instanceof PayslipClientError ? error.code : null;
      setNotice(code ? t(`payslips.clientErrors.${code}`) : t(payslipErrorKey(error)));
    } finally {
      setBusy(null);
    }
  };

  const continueWith = async (result: Analysis) => {
    setMismatch(false);
    let current = batch;
    if (!current) {
      const { batchId } = await createPayslipBatchFn({
        data: {
          period,
          kind: details.kind,
          label: details.label,
          documentName: details.documentName,
          message: details.message || undefined,
          dueDate: details.dueDate || undefined,
          escalateAfterDays: details.escalate ? details.escalateAfterDays : null,
          sourceKind: result.sourceKind,
          sourceName: result.sourceName,
          sourceSha256: result.sourceSha256,
          sourcePages: result.sourcePages,
          sourceSigned: result.sourceSigned,
        },
      });
      current = (await getPayslipBatchFn({ data: { batchId } })).batch;
      setBatch(current);
      // The URL now resumes this draft if the tab is reloaded.
      onCreated?.(batchId);
      void navigate({ to: "/dashboard/payslips/new", search: { batch: batchId }, replace: true });
    }
    setAnalysis(result);
    if (result.noText) setNotice(t("payslips.wizard.scanned"));
    const [reviewed, employees] = await Promise.all([
      runMatch(result.items, current.period),
      listPayslipEmployeesFn({ data: { period: current.period } }),
    ]);
    setOptions(employees.rows);
    setItems(
      reviewed.map((r) =>
        r.employee && uploadedEmployees.has(r.employee.employeeId) ? { ...r, uploaded: true } : r,
      ),
    );
    setProgress(null);
    setStep("review");
  };

  const discardUploaded = async () => {
    setBusy("discard");
    try {
      for (const r of existing.filter(
        (x) => x.itemStatus === "ready" || x.itemStatus === "failed",
      )) {
        await removePayslipItemFn({ data: { itemId: r.id } });
      }
      setExisting([]);
      if (analysis) await continueWith(analysis);
    } catch (error) {
      toast.error(t(payslipErrorKey(error)));
    } finally {
      setBusy(null);
    }
  };

  // -------------------------------------------------------------------------
  // Upload (decision 25): 3 in parallel, retry, pause, self check (decision 20)
  // -------------------------------------------------------------------------
  const toUpload = items.filter(
    (i) => i.status === "assigned" && !i.excluded && !i.uploaded && i.employee,
  );

  const uploadOne = async (item: ReviewItem, blob: Blob) => {
    if (!batch || !item.employee || !item.method) return;
    const method: PayslipMatchMethod = item.method;
    // Decision 20: only the bytes split here can carry a shifted cut; ZIP and chosen files go
    // up untouched. A manual assignment is the reviewer's explicit, audited decision.
    if (analysis?.sourceKind === "split_pdf" && method !== "manual") {
      if (!(await selfCheckBlob(blob, item.cuil, taxId))) throw new Error("self_check_failed");
    }
    const file = new File([blob], "recibo.pdf", { type: "application/pdf" });
    const form = toFormData(
      {
        batchId: batch.id,
        employeeId: item.employee.employeeId,
        method,
        cuil: method === "cuil_confirmed" || method === "cuil_dni" ? item.cuil : undefined,
        fileNumber: method === "file_number" ? item.fileNumber : undefined,
        source: method === "manual" ? undefined : item.source,
        pageFrom: item.pageFrom ?? undefined,
        pageTo: item.pageTo ?? undefined,
        sourceEntry: item.entryName ?? undefined,
      },
      file,
    );
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await uploadPayslipItemFn({ data: form });
        return;
      } catch (error) {
        lastError = error;
        const code = payslipErrorCode(error);
        if (code !== "failed" && code !== "storage_failed") break;
      }
    }
    throw lastError;
  };

  const startUpload = async () => {
    if (!analysis || !batch) return;
    setStep("upload");
    setBusy("upload");
    uploadingRef.current = true;
    pausedRef.current = false;
    setPaused(false);
    const queue = items.filter((i) => i.status === "assigned" && !i.excluded && !i.uploaded);
    let done = 0;
    setProgress({ done, total: queue.length });
    const splitter = analysis.bytes ? createSplitter() : null;
    const mark = (key: string, patch: Partial<ReviewItem>) =>
      setItems((prev) => prev.map((p) => (p.key === key ? { ...p, ...patch } : p)));
    try {
      for (let i = 0; i < queue.length; i += 25) {
        if (pausedRef.current) break;
        const chunk = queue.slice(i, i + 25);
        let blobs: Blob[];
        if (splitter && analysis.bytes) {
          blobs = await splitter.split(
            analysis.bytes,
            chunk.map((c) => ({ pageFrom: c.pageFrom ?? 1, pageTo: c.pageTo ?? 1 })),
          );
        } else {
          blobs = chunk.map((c) => c.blob as Blob);
        }
        let next = 0;
        const worker = async () => {
          while (next < chunk.length && !pausedRef.current) {
            const idx = next++;
            const item = chunk[idx];
            try {
              await uploadOne(item, blobs[idx]);
              mark(item.key, { uploaded: true, uploadError: null });
            } catch (error) {
              const msg = error instanceof Error ? error.message : "";
              mark(item.key, {
                uploadError: msg === "self_check_failed" ? msg : payslipErrorCode(error),
              });
            }
            done += 1;
            setProgress({ done, total: queue.length });
          }
        };
        await Promise.all(Array.from({ length: UPLOAD_CONCURRENCY }, worker));
      }
    } finally {
      splitter?.close();
      uploadingRef.current = false;
      setBusy(null);
    }
  };

  const send = async () => {
    if (!batch) return;
    setBusy("send");
    try {
      const res = await sendPayslipBatchFn({ data: { batchId: batch.id } });
      toast.success(t("payslips.wizard.sent", { count: res.dispatched }));
      void navigate({ to: "/dashboard/payslips/$batchId", params: { batchId: batch.id } });
    } catch (error) {
      toast.error(t(payslipErrorKey(error)));
    } finally {
      setBusy(null);
    }
  };

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  const steps: Step[] = ["details", "file", "review", "upload", "confirm"];
  const failedUploads = items.filter((i) => i.uploadError);
  const uploadedCount = items.filter((i) => i.uploaded).length;

  return (
    <div className="space-y-6">
      <ol className="flex flex-wrap gap-2 text-sm" aria-label={t("payslips.wizard.steps")}>
        {steps.map((s, i) => (
          <li
            key={s}
            aria-current={s === step ? "step" : undefined}
            className={`rounded-full border px-3 py-1 ${s === step ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
          >
            {i + 1}. {t(`payslips.wizard.step.${s}`)}
          </li>
        ))}
      </ol>

      {notice && (
        <Card
          role="alert"
          className="flex items-start gap-2 border-amber-300 bg-amber-50 p-4 text-sm"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>{notice}</span>
        </Card>
      )}

      {step === "details" && (
        <Card className="space-y-4 p-6">
          <RequiredLegend />
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="ps-month" required>
                {t("payslips.wizard.period")}
              </Label>
              <Input
                id="ps-month"
                aria-required
                type="month"
                value={details.month}
                onChange={(e) => {
                  const month = e.target.value;
                  const label = monthLabel(month, lang);
                  setDetails((d) => ({
                    ...d,
                    month,
                    label,
                    documentName: t("payslips.wizard.defaultDocumentName", { label }),
                  }));
                }}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ps-kind">{t("payslips.wizard.kind")}</Label>
              <select
                id="ps-kind"
                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                value={details.kind}
                onChange={(e) =>
                  setDetails((d) => ({ ...d, kind: e.target.value as PayslipBatchKind }))
                }
              >
                {PAYSLIP_BATCH_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(`payslips.kinds.${k}`)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ps-label" required>
                {t("payslips.wizard.label")}
              </Label>
              <Input
                id="ps-label"
                aria-required
                maxLength={80}
                value={details.label}
                onChange={(e) => setDetails((d) => ({ ...d, label: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ps-doc" required>
                {t("payslips.wizard.documentName")}
              </Label>
              <Input
                id="ps-doc"
                aria-required
                maxLength={200}
                value={details.documentName}
                onChange={(e) => setDetails((d) => ({ ...d, documentName: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ps-due">{t("payslips.wizard.dueDate")}</Label>
              <DateInput
                id="ps-due"
                min={today}
                required={false}
                value={details.dueDate}
                onChange={(dueDate) => setDetails((d) => ({ ...d, dueDate }))}
              />
            </div>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={details.escalate}
                  onCheckedChange={(v) => setDetails((d) => ({ ...d, escalate: v === true }))}
                />
                {t("payslips.wizard.escalate")}
              </label>
              {details.escalate && (
                <Input
                  type="number"
                  min={1}
                  max={60}
                  aria-label={t("payslips.wizard.escalateDays")}
                  value={details.escalateAfterDays}
                  onChange={(e) =>
                    setDetails((d) => ({ ...d, escalateAfterDays: Number(e.target.value) || 1 }))
                  }
                />
              )}
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ps-msg">{t("payslips.wizard.message")}</Label>
            <Textarea
              id="ps-msg"
              maxLength={2000}
              value={details.message}
              onChange={(e) => setDetails((d) => ({ ...d, message: e.target.value }))}
            />
          </div>
          <div className="flex justify-end">
            <Button
              disabled={
                !details.month ||
                !details.label.trim() ||
                !details.documentName.trim() ||
                dateBoundsError(details.dueDate, { min: today, required: false }) !== null
              }
              onClick={() => setStep("file")}
            >
              {t("payslips.wizard.next")}
            </Button>
          </div>
        </Card>
      )}

      {step === "file" && (
        <Card className="space-y-4 p-6">
          {batch && (
            <p className="text-sm text-muted-foreground">
              {t("payslips.wizard.resuming", { label: batch.label, count: existing.length })}
            </p>
          )}
          <p className="text-sm text-muted-foreground">{t("payslips.wizard.fileHint")}</p>
          <div className="grid gap-4 md:grid-cols-3">
            {(
              [
                ["split_pdf", ".pdf,application/pdf", false],
                ["zip", ".zip,application/zip", false],
                ["files", ".pdf,application/pdf", true],
              ] as const
            ).map(([kind, accept, multiple]) => (
              <label
                key={kind}
                className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed p-6 text-center hover:bg-accent"
              >
                <FileUp className="size-6" />
                <span className="font-medium">{t(`payslips.wizard.source.${kind}`)}</span>
                <span className="text-xs text-muted-foreground">
                  {t(`payslips.wizard.sourceHint.${kind}`)}
                </span>
                <input
                  type="file"
                  className="sr-only"
                  accept={accept}
                  multiple={multiple}
                  disabled={busy !== null}
                  onChange={(e) => {
                    const list = Array.from(e.target.files ?? []);
                    e.target.value = "";
                    void onFiles(kind, list);
                  }}
                />
              </label>
            ))}
          </div>
          {busy === "analyze" && (
            <div className="space-y-2" aria-live="polite">
              <p className="flex items-center gap-2 text-sm">
                <Loader2 className="size-4 animate-spin" /> {t("payslips.wizard.analyzing")}
              </p>
              {progress && <Progress value={(progress.done / Math.max(1, progress.total)) * 100} />}
            </div>
          )}
          {mismatch && (
            <Card role="alert" className="space-y-3 border-destructive p-4">
              <p className="text-sm">{t("payslips.wizard.otherFile")}</p>
              <div className="flex gap-2">
                <Button variant="destructive" disabled={busy !== null} onClick={discardUploaded}>
                  {t("payslips.wizard.discardUploaded")}
                </Button>
                <Button variant="outline" onClick={() => setMismatch(false)}>
                  {t("payslips.wizard.chooseAgain")}
                </Button>
              </div>
            </Card>
          )}
          {!batch && (
            <div className="flex justify-start">
              <Button variant="ghost" onClick={() => setStep("details")}>
                {t("payslips.wizard.back")}
              </Button>
            </div>
          )}
        </Card>
      )}

      {step === "review" && analysis && batch && (
        <ReviewStep
          analysis={analysis}
          batchId={batch.id}
          items={items}
          setItems={setItems}
          options={options}
          manualOnly={manualOnly}
          onBack={() => setStep("file")}
          onContinue={() => void startUpload()}
          canContinue={toUpload.length > 0 || uploadedCount > 0}
        />
      )}

      {step === "upload" && (
        <Card className="space-y-4 p-6" aria-live="polite">
          <p className="font-medium">{t("payslips.wizard.uploading")}</p>
          {progress && (
            <>
              <Progress value={(progress.done / Math.max(1, progress.total)) * 100} />
              <p className="text-sm text-muted-foreground">
                {t("payslips.wizard.uploadProgress", {
                  done: progress.done,
                  total: progress.total,
                })}
              </p>
            </>
          )}
          {failedUploads.length > 0 && (
            <div className="space-y-1 text-sm">
              <p className="font-medium text-destructive">
                {t("payslips.wizard.uploadFailed", { count: failedUploads.length })}
              </p>
              <ul className="max-h-40 overflow-y-auto">
                {failedUploads.map((f) => (
                  <li key={f.key}>
                    {f.employee?.fullName ?? "—"}:{" "}
                    {f.uploadError === "self_check_failed"
                      ? t("payslips.wizard.selfCheckFailed")
                      : t(`payslips.errors.${f.uploadError}`)}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {busy === "upload" ? (
              <Button
                variant="outline"
                onClick={() => {
                  pausedRef.current = true;
                  setPaused(true);
                }}
              >
                <Pause className="mr-1 size-4" /> {t("payslips.wizard.pause")}
              </Button>
            ) : (
              <>
                {(paused || failedUploads.length > 0) && (
                  <Button variant="outline" onClick={() => void startUpload()}>
                    <Play className="mr-1 size-4" /> {t("payslips.wizard.resumeUpload")}
                  </Button>
                )}
                <Button disabled={uploadedCount === 0} onClick={() => setStep("confirm")}>
                  {t("payslips.wizard.next")}
                </Button>
              </>
            )}
          </div>
        </Card>
      )}

      {step === "confirm" && batch && (
        <Card className="space-y-4 p-6">
          <h2 className="text-lg font-bold">{t("payslips.wizard.confirmTitle")}</h2>
          <dl className="grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
            <div>
              <dt className="text-muted-foreground">{t("payslips.wizard.countPayslips")}</dt>
              <dd className="text-2xl font-bold">{uploadedCount + existing.length}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t("payslips.wizard.countMails")}</dt>
              <dd className="text-2xl font-bold">{uploadedCount + existing.length}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t("payslips.wizard.countNoEmail")}</dt>
              <dd className="text-2xl font-bold">
                {items.filter((i) => i.why === "no_email").length}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t("payslips.wizard.countExcluded")}</dt>
              <dd className="text-2xl font-bold">{items.filter((i) => i.excluded).length}</dd>
            </div>
          </dl>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={confirmed} onCheckedChange={(v) => setConfirmed(v === true)} />
            {t("payslips.wizard.reviewed")}
          </label>
          <div className="flex justify-between">
            <Button variant="ghost" onClick={() => setStep("upload")}>
              {t("payslips.wizard.back")}
            </Button>
            <Button disabled={!confirmed || busy !== null} onClick={send}>
              {busy === "send" && <Loader2 className="mr-1 size-4 animate-spin" />}
              {t("payslips.wizard.send")}
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
