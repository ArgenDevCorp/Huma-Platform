/**
 * Document generation from a template (B16 T8). With `employee` it is the individual dialog
 * (person profile); without it, the batch wizard (Documentos): people picker, optional CSV of
 * per-person values, precheck, a job processed in chunks of 5 with progress, retry and cancel.
 * Field values never persist in HUMA: they travel in the request and stay only in the PDF.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, FilePlus2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useT } from "@/lib/i18n";
import { useActiveOrg, usePayrollModel } from "@/lib/people/hooks";
import { useDocPermissions, useDocTemplates } from "@/lib/doc-templates/hooks";
import { parseGenerationCsv } from "@/lib/doc-templates/csv-import";
import { templatesListState } from "@/lib/doc-templates/dialog-state";
import {
  cancelGenerationJobFn,
  createGenerationJobFn,
  generateDocumentFn,
  getDocTemplateVersionFn,
  getGenerationJobFn,
  precheckGenerationFn,
  retryGenerationItemsFn,
  runGenerationChunkFn,
} from "@/lib/doc-templates.functions";
import type {
  CustomField,
  DocLocale,
  GenerationMode,
  PrecheckRow,
} from "@/lib/doc-templates/types";
import { openGenerationJobsQueryOptions } from "@/lib/doc-templates/queries";
import { docErrorText } from "../shared";

type Values = Record<string, string>;
type Progress = { jobId: string; total: number; done: number; failed: number; running: boolean };
/** An open job resumed with "Continuar" (decision 28): its version, locale and mode are fixed. */
type Resume = {
  jobId: string;
  versionId: string;
  total: number;
  items: { itemId: string; employeeId: string }[];
};

const JOB_TTL_MS = 7 * 24 * 3600 * 1000;

/** Precheck rows that block generation. `exited` only blocks sign mode (decision 27). */
function blockingRows(rows: readonly PrecheckRow[], mode: GenerationMode): PrecheckRow[] {
  return rows.filter(
    (r) =>
      r.missing.length > 0 ||
      r.unsupported.length > 0 ||
      (mode === "sign" && (r.exited || r.noEmail)),
  );
}

const CHUNK = 5;
const BIG_SIGN_BATCH = 80;

export function GenerateDocumentDialog({
  open,
  onOpenChange,
  employee,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  employee?: { id: string; name: string };
}) {
  const { t, lang } = useT();
  const uiLocale: DocLocale = lang === "en" ? "en" : "es";
  const perms = useDocPermissions();
  const { orgId } = useActiveOrg();
  const list = useDocTemplates(uiLocale);
  const published = (list.data?.templates ?? []).filter((x) => x.currentVersionId && !x.archived);
  const listState = templatesListState({
    isLoading: list.isLoading,
    isError: list.isError,
    published: published.length,
    canEditTemplates: perms.editTemplates,
  });

  const [templateId, setTemplateId] = useState("");
  const [resume, setResume] = useState<Resume | null>(null);
  const tpl = published.find((x) => x.id === templateId) ?? null;
  const versionId = resume?.versionId ?? tpl?.currentVersionId ?? null;
  const openJobs = useQuery({
    ...openGenerationJobsQueryOptions(orgId),
    enabled: open && !employee && Boolean(orgId),
  });
  const versionQ = useQuery({
    queryKey: ["doc-templates", orgId, "version", versionId],
    queryFn: () => getDocTemplateVersionFn({ data: { versionId: versionId! } }),
    enabled: open && Boolean(versionId),
  });
  const version = versionQ.data ?? null;
  const fields: CustomField[] = version?.customFields ?? [];

  const [locale, setLocale] = useState<DocLocale>(uiLocale);
  const [mode, setMode] = useState<GenerationMode>(perms.saveToRecord ? "save" : "sign");
  const [values, setValues] = useState<Values>({});
  const [expiresInDays, setExpiresInDays] = useState(14);
  const [dueDate, setDueDate] = useState("");
  const [message, setMessage] = useState("");
  const [allowBlank, setAllowBlank] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string[]>(employee ? [employee.id] : []);
  const [csvValues, setCsvValues] = useState<Record<string, Values>>({});
  const [precheck, setPrecheck] = useState<PrecheckRow[] | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const requestId = useRef<string>(crypto.randomUUID());

  useEffect(() => {
    if (!version) return;
    const locales = version.contents.map((c) => c.locale);
    if (!locales.includes(locale)) setLocale(locales[0] ?? uiLocale);
    setPrecheck(null);
  }, [version, locale, uiLocale]);

  const reset = () => {
    setPrecheck(null);
    setProgress(null);
    setValues({});
    setCsvValues({});
    setResume(null);
    requestId.current = crypto.randomUUID();
  };
  const close = () => {
    if (progress?.running) return;
    onOpenChange(false);
    reset();
  };

  const sensitiveBlocked = Boolean(version?.usesSensitive) && !perms.sensitive;
  const saveBlocked = mode === "save" && !perms.saveToRecord;
  const sign =
    mode === "sign"
      ? { expiresInDays, dueDate: dueDate || null, message: message.trim() || null }
      : null;
  const shared = Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim() !== ""));
  const canRun =
    Boolean(versionId) && !sensitiveBlocked && !saveBlocked && selected.length > 0 && !busy;

  const runCheck = async () => {
    if (!versionId) return null;
    const r = await precheckGenerationFn({
      data: {
        versionId,
        locale,
        mode,
        employeeIds: selected,
        shared,
        values: Object.keys(csvValues).length ? csvValues : undefined,
      },
    });
    setPrecheck(r.rows);
    return r.rows;
  };

  const generateOne = async () => {
    if (!versionId || !employee) return;
    setBusy(true);
    try {
      const rows = precheck ?? (await runCheck());
      if (rows && blockingRows(rows, mode).length > 0 && !allowBlank) return;
      const r = await generateDocumentFn({
        data: {
          requestId: requestId.current,
          versionId,
          locale,
          mode,
          employeeId: employee.id,
          values: shared,
          sign,
          allowBlank,
        },
      });
      toast.success(
        r.alreadyDone
          ? t("docGeneration.alreadyDone")
          : mode === "sign"
            ? t("docGeneration.sent")
            : t("docGeneration.generated", { count: r.pages }),
      );
      onOpenChange(false);
      reset();
    } catch (e) {
      toast.error(docErrorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  const process = async (
    jobId: string,
    itemIds: { itemId: string; employeeId: string }[],
    total: number,
  ) => {
    let done = total - itemIds.length;
    let failed = 0;
    // Skipped = the job was cancelled meanwhile (another tab or person): never counted as ok.
    let skipped = 0;
    setProgress({ jobId, total, done, failed, running: true });
    for (let i = 0; i < itemIds.length; i += CHUNK) {
      const slice = itemIds.slice(i, i + CHUNK);
      try {
        const r = await runGenerationChunkFn({
          data: {
            jobId,
            allowBlank,
            items: slice.map((s) => ({
              itemId: s.itemId,
              values: { ...shared, ...(csvValues[s.employeeId] ?? {}) },
            })),
          },
        });
        for (const it of r.items) {
          if (it.status !== "pending") done++;
          if (it.status === "failed") failed++;
          if (it.status === "skipped") skipped++;
        }
      } catch (e) {
        toast.error(docErrorText(t, e));
        setProgress({ jobId, total, done, failed, running: false });
        return;
      }
      setProgress({ jobId, total, done, failed, running: true });
    }
    setProgress({ jobId, total, done, failed, running: false });
    const ok = done - failed - skipped;
    toast.success(
      skipped > 0
        ? t("docGeneration.doneSkipped", { ok, failed, skipped })
        : t("docGeneration.done", { ok, failed }),
    );
  };

  const startBatch = async () => {
    if (!versionId) return;
    setBusy(true);
    try {
      if (resume) {
        // "Continuar": the job already exists; only its pending items are processed.
        await process(resume.jobId, resume.items, resume.total);
        return;
      }
      const { jobId } = await createGenerationJobFn({
        data: { versionId, locale, mode, employeeIds: selected, sign },
      });
      const job = await getGenerationJobFn({ data: { jobId } });
      await process(
        jobId,
        job.items
          .filter((i) => i.status === "pending")
          .map((i) => ({ itemId: i.id, employeeId: i.employeeId })),
        job.total,
      );
    } catch (e) {
      toast.error(docErrorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  const retry = async () => {
    if (!progress) return;
    setBusy(true);
    try {
      await retryGenerationItemsFn({ data: { jobId: progress.jobId } });
      const job = await getGenerationJobFn({ data: { jobId: progress.jobId } });
      if (job.expired) {
        toast.error(t("docGeneration.expired"));
        return;
      }
      await process(
        progress.jobId,
        job.items
          .filter((i) => i.status === "pending")
          .map((i) => ({ itemId: i.id, employeeId: i.employeeId })),
        job.total,
      );
    } catch (e) {
      toast.error(docErrorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  const cancelJob = async () => {
    if (!progress) return;
    try {
      await cancelGenerationJobFn({ data: { jobId: progress.jobId } });
    } catch (e) {
      toast.error(docErrorText(t, e));
    }
    close();
  };

  const continueJob = async (jobId: string) => {
    setBusy(true);
    try {
      const job = await getGenerationJobFn({ data: { jobId } });
      if (job.expired || job.status !== "open") {
        toast.error(t("docGeneration.expired"));
        return;
      }
      const items = job.items
        .filter((i) => i.status === "pending")
        .map((i) => ({ itemId: i.id, employeeId: i.employeeId }));
      reset();
      setTemplateId(job.templateId);
      setResume({ jobId: job.id, versionId: job.versionId, total: job.total, items });
      setLocale(job.locale);
      setMode(job.mode);
      setSelected(items.map((i) => i.employeeId));
    } catch (e) {
      toast.error(docErrorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  const issues = blockingRows(precheck ?? [], mode);
  const resumable = (openJobs.data ?? []).filter(
    (j) => Date.parse(j.createdAt) >= Date.now() - JOB_TTL_MS,
  );

  return (
    <Dialog open={open} onOpenChange={(v) => (v ? onOpenChange(true) : close())}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {employee
              ? `${t("docGeneration.title")} · ${employee.name}`
              : t("docGeneration.batchTitle")}
          </DialogTitle>
        </DialogHeader>
        {listState === "error" ? (
          <div role="alert" className="space-y-3 text-sm">
            <p className="text-muted-foreground">{t("docGeneration.templatesLoadError")}</p>
            <Button variant="outline" onClick={() => void list.refetch()}>
              {t("docGeneration.retryLoad")}
            </Button>
          </div>
        ) : listState === "empty-create" || listState === "empty-ask" ? (
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">{t("docGeneration.noTemplates")}</p>
            {listState === "empty-create" ? (
              <Button asChild className="gap-1.5">
                <Link to="/dashboard/templates" search={{ tab: "documents" }} onClick={close}>
                  <FilePlus2 className="h-4 w-4" /> {t("docGeneration.createTemplate")}
                </Link>
              </Button>
            ) : (
              <p className="text-muted-foreground">{t("docGeneration.askAdmin")}</p>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {!employee && !progress && !resume && resumable.length > 0 && (
              <div className="space-y-1 rounded-md border p-3 text-sm">
                <p className="font-medium">{t("docGeneration.openJobs")}</p>
                {resumable.map((j) => (
                  <div key={j.id} className="flex items-center justify-between gap-2">
                    <span>
                      {(list.data?.templates ?? []).find((x) => x.id === j.templateId)?.name ?? "—"}{" "}
                      · {t(`docGeneration.modes.${j.mode === "sign" ? "sign" : "save"}`)} ·{" "}
                      <span className="text-muted-foreground">
                        {new Date(j.createdAt).toLocaleString(lang)}
                      </span>
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void continueJob(j.id)}
                    >
                      {t("docGeneration.continue")}
                    </Button>
                  </div>
                ))}
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>{t("docGeneration.template")}</Label>
                <Select
                  value={templateId}
                  disabled={progress !== null || resume !== null}
                  onValueChange={(v) => {
                    setTemplateId(v);
                    reset();
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t("docGeneration.pickTemplate")} />
                  </SelectTrigger>
                  <SelectContent>
                    {published.map((x) => (
                      <SelectItem key={x.id} value={x.id}>
                        {x.name} (v{x.currentVersionNo})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>{t("docGeneration.locale")}</Label>
                <Select
                  value={locale}
                  disabled={!version || progress !== null || resume !== null}
                  onValueChange={(v) => setLocale(v as DocLocale)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(version?.contents ?? []).map((c) => (
                      <SelectItem key={c.locale} value={c.locale}>
                        {t(`docTemplates.locales.${c.locale}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>{t("docGeneration.mode")}</Label>
              <Select
                value={mode}
                disabled={progress !== null || resume !== null}
                onValueChange={(v) => {
                  setMode(v as GenerationMode);
                  setPrecheck(null);
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="save" disabled={!perms.saveToRecord}>
                    {t("docGeneration.modes.save")}
                  </SelectItem>
                  <SelectItem value="sign">{t("docGeneration.modes.sign")}</SelectItem>
                </SelectContent>
              </Select>
              {saveBlocked && (
                <p className="text-xs text-destructive">{t("docGeneration.saveNeedsPermission")}</p>
              )}
              {sensitiveBlocked && (
                <p className="text-xs text-destructive">
                  {t("docGeneration.sensitiveNeedsPermission")}
                </p>
              )}
            </div>

            {mode === "sign" && !resume && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="gen-exp">{t("docGeneration.expiresInDays")}</Label>
                  <Input
                    id="gen-exp"
                    type="number"
                    min={2}
                    max={90}
                    value={expiresInDays}
                    onChange={(e) =>
                      setExpiresInDays(Math.min(90, Math.max(2, Number(e.target.value) || 14)))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="gen-due">{t("docGeneration.dueDate")}</Label>
                  <Input
                    id="gen-due"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="gen-msg">{t("docGeneration.message")}</Label>
                  <Textarea
                    id="gen-msg"
                    maxLength={2000}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                  />
                </div>
              </div>
            )}

            {fields.length > 0 && (
              <div className="space-y-2">
                <Label>{t("docGeneration.fields")}</Label>
                <p className="text-xs text-muted-foreground">
                  {t("docTemplates.fields.notStored")}
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {fields.map((f) => (
                    <div key={f.key} className="space-y-1">
                      <Label htmlFor={`gen-${f.key}`} className="text-xs">
                        {f.label}
                        {f.required ? " *" : ""}
                      </Label>
                      {f.type === "long_text" ? (
                        <Textarea
                          id={`gen-${f.key}`}
                          maxLength={2000}
                          value={values[f.key] ?? ""}
                          onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                        />
                      ) : (
                        <Input
                          id={`gen-${f.key}`}
                          type={f.type === "date" ? "date" : f.type === "text" ? "text" : "number"}
                          value={values[f.key] ?? ""}
                          onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!employee && (
              <BatchPeople
                mode={mode}
                selected={selected}
                onChange={(ids) => {
                  setSelected(ids);
                  setPrecheck(null);
                }}
                fields={fields}
                onCsv={setCsvValues}
                disabled={progress !== null}
                locked={resume !== null}
              />
            )}

            {mode === "sign" && selected.length > BIG_SIGN_BATCH && (
              <p className="flex items-center gap-1.5 text-sm text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-4 w-4" /> {t("docGeneration.bigSignBatch")}
              </p>
            )}

            {precheck && (
              <div className="space-y-1 rounded-md border p-3 text-sm">
                {issues.length === 0 ? (
                  <p>{t("docGeneration.precheckOk", { count: precheck.length })}</p>
                ) : (
                  <>
                    <p className="font-medium">
                      {t("docGeneration.precheckIssues", { count: issues.length })}
                    </p>
                    <ul className="max-h-40 list-disc overflow-y-auto pl-5">
                      {issues.map((r) => (
                        <li key={r.employeeId}>
                          {r.name}:{" "}
                          {[
                            r.missing.length
                              ? t("docGeneration.missing", { keys: r.missing.join(", ") })
                              : null,
                            mode === "sign" && r.noEmail ? t("docGeneration.noEmail") : null,
                            r.exited ? t("docGeneration.exited") : null,
                            r.unsupported.length ? t("docGeneration.unsupported") : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </li>
                      ))}
                    </ul>
                    <label className="flex items-center gap-2 pt-1">
                      <Checkbox
                        checked={allowBlank}
                        onCheckedChange={(v) => setAllowBlank(v === true)}
                      />
                      {t("docGeneration.allowBlank")}
                    </label>
                  </>
                )}
              </div>
            )}

            {progress && (
              <div className="space-y-1 rounded-md border p-3 text-sm" aria-live="polite">
                <div className="h-2 w-full overflow-hidden rounded bg-muted">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }}
                  />
                </div>
                <p>{t("docGeneration.progress", { done: progress.done, total: progress.total })}</p>
                {progress.failed > 0 && (
                  <p className="text-destructive">
                    {t("docGeneration.failedCount", { n: progress.failed })}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
        <DialogFooter className="flex-wrap gap-2">
          {progress && !progress.running ? (
            <>
              {progress.failed > 0 && (
                <Button variant="outline" disabled={busy} onClick={retry}>
                  {t("docGeneration.retry")}
                </Button>
              )}
              {progress.done < progress.total && (
                <Button variant="ghost" disabled={busy} onClick={cancelJob}>
                  {t("docGeneration.cancelJob")}
                </Button>
              )}
              <Button onClick={close}>{t("docGeneration.close")}</Button>
            </>
          ) : progress ? null : (
            <>
              <Button variant="ghost" onClick={close}>
                {t("docGeneration.cancel")}
              </Button>
              <Button
                variant="outline"
                disabled={!canRun}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await runCheck();
                  } catch (e) {
                    toast.error(docErrorText(t, e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {t("docGeneration.precheck")}
              </Button>
              <Button
                disabled={!canRun || precheck === null || (issues.length > 0 && !allowBlank)}
                onClick={employee ? generateOne : startBatch}
              >
                {t("docGeneration.generate")}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BatchPeople({
  mode,
  selected,
  onChange,
  fields,
  onCsv,
  disabled,
  locked,
}: {
  mode: GenerationMode;
  selected: string[];
  onChange: (ids: string[]) => void;
  fields: CustomField[];
  onCsv: (v: Record<string, Values>) => void;
  disabled: boolean;
  /** Resuming a job: the people are the job's pending items (CSV values can be loaded again). */
  locked: boolean;
}) {
  const { t } = useT();
  const { rows } = usePayrollModel();
  const [query, setQuery] = useState("");
  // Exited people only block sign mode (decision 27): a certificate in save mode is normal.
  const active = useMemo(
    () => (mode === "save" ? rows : rows.filter((r) => r.stage !== "exited")),
    [rows, mode],
  );
  const shown = active.filter((r) => r.fullName.toLowerCase().includes(query.toLowerCase()));
  const set = new Set(selected);

  const loadCsv = async (file: File) => {
    const roster = new Map(active.map((r) => [String(r.fileNumber), r.id]));
    const res = parseGenerationCsv(await file.text(), fields, roster);
    if (res.errors.length) {
      const e = res.errors[0];
      toast.error(
        t("docGeneration.csvErrors", { count: res.errors.length, row: e.row, reason: e.reason }),
      );
      return;
    }
    const values = res.values as Record<string, Values>;
    onCsv(values);
    const ids = Object.keys(values);
    if (!locked) onChange([...new Set([...selected, ...ids])].slice(0, 200));
    toast.success(t("docGeneration.csvLoaded", { count: ids.length }));
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label>{t("docGeneration.people")}</Label>
        <span className="text-xs text-muted-foreground">
          {t("docGeneration.selected", { count: selected.length })}
        </span>
      </div>
      <Input
        placeholder={t("docGeneration.search")}
        value={query}
        disabled={disabled || locked}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2">
        {shown.map((r) => (
          <label key={r.id} className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={set.has(r.id)}
              disabled={disabled || locked || (!set.has(r.id) && selected.length >= 200)}
              onCheckedChange={(v) =>
                onChange(v === true ? [...selected, r.id] : selected.filter((x) => x !== r.id))
              }
            />
            {r.fullName}
          </label>
        ))}
      </div>
      {fields.length > 0 && (
        <div className="space-y-1">
          <Label htmlFor="gen-csv" className="text-xs">
            {t("docGeneration.csv")}
          </Label>
          <Input
            id="gen-csv"
            type="file"
            accept=".csv,text/csv"
            disabled={disabled}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void loadCsv(f);
            }}
          />
          <p className="text-xs text-muted-foreground">{t("docGeneration.csvHint")}</p>
        </div>
      )}
    </div>
  );
}
