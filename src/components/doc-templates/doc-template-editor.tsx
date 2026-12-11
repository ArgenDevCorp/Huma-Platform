/**
 * Document template editor (B16 T7): content per locale, page layout, fill-in fields,
 * approximate preview and PDF downloads, versions and generated documents.
 * Read-only without templates:edit.
 */
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { Link, useBlocker, useRouteContext } from "@tanstack/react-router";
import { AlertTriangle, ArrowLeft, Download, Lock, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TemplateBodyPreview } from "@/components/templates/template-body-preview";
import { useT } from "@/lib/i18n";
import { leavesPage } from "@/lib/navigation-guard";
import { expandBlocks } from "@/lib/email-templates/rich-text";
import { useActiveOrg, useOrgToday, usePayrollModel } from "@/lib/people/hooks";
import { classifyTemplate, CUSTOM_FIELD_KEY } from "@/lib/doc-templates/variables";
import { sampleValues } from "@/lib/doc-templates/sample";
import {
  downloadBase64Pdf,
  useDocPermissions,
  useDocTemplate,
  useDocTemplateActions,
  useGeneratedDocuments,
  useTemplateBlocks,
} from "@/lib/doc-templates/hooks";
import { previewDocPdfFn } from "@/lib/doc-templates.functions";
import {
  DEFAULT_PAGE_SETTINGS,
  DOC_LOCALES,
  type CustomField,
  type CustomFieldType,
  type DocContent,
  type DocDraft,
  type DocLocale,
  type PageSettings,
} from "@/lib/doc-templates/types";
import { docErrorText, docVariableGroups } from "./shared";

const RichTemplateEditor = lazy(() => import("@/components/templates/rich-template-editor"));
const FIELD_TYPES: CustomFieldType[] = ["text", "long_text", "date", "number", "money"];
const NONE = "__none__";

export function DocTemplateEditor({ templateId }: { templateId: string }) {
  const { t, lang } = useT();
  const perms = useDocPermissions();
  const q = useDocTemplate(templateId);
  const blocksQ = useTemplateBlocks();
  const actions = useDocTemplateActions();
  const canEdit = perms.editTemplates;

  const [draft, setDraft] = useState<DocDraft | null>(null);
  const [revision, setRevision] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [locale, setLocale] = useState<DocLocale>("es");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"publish" | "discard" | null>(null);
  const emitted = useRef(new Map<string, string>());
  const [restoreId, setRestoreId] = useState<{ id: string; n: number } | null>(null);

  const detail = q.data;
  // Load the draft (or the current version as a starting point) when the server data changes
  // and there are no local edits.
  useEffect(() => {
    if (!detail || dirty) return;
    const src = detail.draft ?? detail.current;
    setDraft(
      src
        ? { settings: src.settings, customFields: src.customFields, contents: src.contents }
        : {
            settings: DEFAULT_PAGE_SETTINGS,
            customFields: [],
            contents: [{ locale: detail.template.defaultLocale, title: "", body: "" }],
          },
    );
    setRevision(detail.draft?.revision ?? null);
    setLocale((cur) =>
      src?.contents.some((c) => c.locale === cur) ? cur : detail.template.defaultLocale,
    );
  }, [detail, dirty]);

  // Unsaved changes: leaving the page (the back link, the menu, the browser) asks first; the
  // browser's own prompt covers closing or reloading the tab.
  const leave = useBlocker({
    shouldBlockFn: ({ current, next }) => dirty && leavesPage(current, next),
    enableBeforeUnload: dirty,
    withResolver: true,
  });

  const liveBlocks = useMemo(() => (blocksQ.data ?? []).filter((b) => !b.archived), [blocksQ.data]);
  const blockMap = useMemo(
    () => Object.fromEntries(liveBlocks.map((b) => [b.key, b.body])),
    [liveBlocks],
  );

  if (q.isLoading || (!draft && !q.error)) {
    return <Card className="p-8 text-center text-muted-foreground">…</Card>;
  }
  if (q.error || !detail || !draft) {
    return (
      <Card role="alert" className="space-y-3 p-8 text-center">
        <p className="text-muted-foreground">{docErrorText(t, q.error)}</p>
        <Button variant="outline" onClick={() => q.refetch()}>
          <RefreshCw className="mr-2 h-4 w-4" /> {t("docTemplates.list.retry")}
        </Button>
      </Card>
    );
  }

  const tpl = detail.template;
  const content = draft.contents.find((c) => c.locale === locale) ?? draft.contents[0];
  const cls = classifyTemplate(draft.contents, draft.customFields);
  const problems = [
    cls.unknown.length
      ? `${t("docTemplates.errors.unknown_variables")} ${cls.unknown.join(", ")}`
      : null,
    cls.restrictedInTitle.length
      ? `${t("docTemplates.errors.restricted_variables_in_title")} ${cls.restrictedInTitle.join(", ")}`
      : null,
    cls.undeclared.length
      ? `${t("docTemplates.errors.undeclared_field")} ${cls.undeclared.join(", ")}`
      : null,
  ].filter((x): x is string => x !== null);

  const change = (next: DocDraft) => {
    setDraft(next);
    setDirty(true);
  };
  const setContent = (patch: Partial<DocContent>) =>
    change({
      ...draft,
      contents: draft.contents.map((c) => (c.locale === content.locale ? { ...c, ...patch } : c)),
    });
  const setSettings = (s: PageSettings) => change({ ...draft, settings: s });

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast.success(ok);
      return true;
    } catch (e) {
      toast.error(docErrorText(t, e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      const r = (await actions.saveDraft(templateId, draft, revision)) as { revision?: number };
      if (typeof r?.revision === "number") setRevision(r.revision);
      setDirty(false);
    }, t("docTemplates.editor.saved"));

  const nextNo = (detail.versions[0]?.versionNo ?? 0) + 1;
  const publish = () =>
    run(
      async () => {
        if (revision === null) throw new Error("not_published");
        await actions.publish(templateId, revision);
        setDirty(false);
      },
      t("docTemplates.editor.published", { n: nextNo }),
    );

  const missingLocales = DOC_LOCALES.filter((l) => !draft.contents.some((c) => c.locale === l));

  return (
    <div className="space-y-4">
      <Link
        to="/dashboard/templates"
        search={{ tab: "documents" }}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> {t("docTemplates.editor.back")}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{tpl.name}</h1>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {detail.draft ? (
              <Badge variant="outline">
                {t("docTemplates.editor.draftLabel", { n: detail.draft.revision })}
              </Badge>
            ) : null}
            {tpl.currentVersionNo !== null && (
              <Badge variant="secondary">
                {t("docTemplates.editor.currentLabel", { n: tpl.currentVersionNo })}
              </Badge>
            )}
            {dirty && <Badge variant="destructive">{t("docTemplates.editor.unsaved")}</Badge>}
          </div>
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy || !dirty} onClick={save}>
              {t("docTemplates.editor.saveDraft")}
            </Button>
            <Button
              variant="secondary"
              disabled={busy || dirty || revision === null || problems.length > 0}
              title={dirty ? t("docTemplates.editor.publishNeedsSave") : undefined}
              onClick={() => setConfirm("publish")}
            >
              {t("docTemplates.editor.publish")}
            </Button>
            {detail.draft && (
              <Button variant="ghost" disabled={busy} onClick={() => setConfirm("discard")}>
                {t("docTemplates.editor.discard")}
              </Button>
            )}
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => run(() => actions.archive(templateId, !tpl.archived))}
            >
              {tpl.archived ? t("docTemplates.editor.unarchive") : t("docTemplates.editor.archive")}
            </Button>
          </div>
        )}
      </div>

      {!canEdit && (
        <p className="rounded-md border border-border bg-muted/30 p-3 text-sm">
          {t("docTemplates.editor.readOnly")}
        </p>
      )}
      {tpl.archived && (
        <p className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">
          {t("docTemplates.editor.archivedBanner")}
        </p>
      )}
      {!tpl.currentVersionId && (
        <p className="text-sm text-muted-foreground">{t("docTemplates.editor.noVersion")}</p>
      )}

      <Tabs defaultValue="content">
        <TabsList className="flex-wrap">
          <TabsTrigger value="content">{t("docTemplates.editor.tabs.content")}</TabsTrigger>
          <TabsTrigger value="layout">{t("docTemplates.editor.tabs.layout")}</TabsTrigger>
          <TabsTrigger value="fields">{t("docTemplates.editor.tabs.fields")}</TabsTrigger>
          <TabsTrigger value="preview">{t("docTemplates.editor.tabs.preview")}</TabsTrigger>
          <TabsTrigger value="history">{t("docTemplates.editor.tabs.history")}</TabsTrigger>
          {perms.viewGenerated && (
            <TabsTrigger value="generated">{t("docTemplates.editor.tabs.generated")}</TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="content" className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {draft.contents.map((c) => (
              <Button
                key={c.locale}
                size="sm"
                variant={c.locale === content.locale ? "default" : "outline"}
                onClick={() => setLocale(c.locale)}
              >
                {t(`docTemplates.locales.${c.locale}`)}
              </Button>
            ))}
            {canEdit &&
              missingLocales.map((l) => (
                <Button
                  key={l}
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    change({
                      ...draft,
                      contents: [...draft.contents, { locale: l, title: "", body: "" }],
                    });
                    setLocale(l);
                  }}
                >
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  {t("docTemplates.editor.addLocale", { locale: t(`docTemplates.locales.${l}`) })}
                </Button>
              ))}
            {canEdit && content.locale !== tpl.defaultLocale && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  change({
                    ...draft,
                    contents: draft.contents.filter((c) => c.locale !== content.locale),
                  });
                  setLocale(tpl.defaultLocale);
                }}
              >
                <Trash2 className="mr-1 h-3.5 w-3.5" />
                {t("docTemplates.editor.removeLocale", {
                  locale: t(`docTemplates.locales.${content.locale}`),
                })}
              </Button>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dt-title">{t("docTemplates.editor.title")}</Label>
            <Input
              id="dt-title"
              value={content.title}
              maxLength={200}
              disabled={!canEdit}
              onChange={(e) => setContent({ title: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">{t("docTemplates.editor.titleHint")}</p>
          </div>
          <div className="space-y-1.5">
            <Label>{t("docTemplates.editor.body")}</Label>
            {canEdit ? (
              <Suspense fallback={<div className="min-h-[20rem] rounded-lg border" />}>
                <RichTemplateEditor
                  key={content.locale}
                  value={content.body}
                  onChange={(html) =>
                    setDraft((cur) => {
                      if (!cur) return cur;
                      // The editor emits its normalized HTML on mount: not a user change.
                      const base = emitted.current.get(content.locale);
                      if (base === undefined) emitted.current.set(content.locale, html);
                      else if (base !== html) setDirty(true);
                      return {
                        ...cur,
                        contents: cur.contents.map((c) =>
                          c.locale === content.locale ? { ...c, body: html } : c,
                        ),
                      };
                    })
                  }
                  variables={[]}
                  variableGroups={docVariableGroups(t, draft.customFields)}
                  blocks={liveBlocks.map((b) => ({ key: b.key, name: b.name }))}
                  pageBreaks
                  ariaLabel={t("docTemplates.editor.body")}
                />
              </Suspense>
            ) : (
              <div className="rounded-lg border p-4">
                <TemplateBodyPreview body={content.body} values={{}} />
              </div>
            )}
          </div>
          {cls.usesSensitive && (
            <p className="flex items-center gap-1.5 text-sm text-amber-700 dark:text-amber-400">
              <Lock className="h-4 w-4" /> {t("docTemplates.editor.sensitiveNotice")}
            </p>
          )}
          {problems.map((p) => (
            <p key={p} role="alert" className="flex items-center gap-1.5 text-sm text-destructive">
              <AlertTriangle className="h-4 w-4" /> {p}
            </p>
          ))}
        </TabsContent>

        <TabsContent value="layout" className="mt-4">
          <LayoutPanel
            settings={draft.settings}
            onChange={setSettings}
            disabled={!canEdit}
            blocks={liveBlocks.map((b) => ({ key: b.key, name: b.name }))}
          />
        </TabsContent>

        <TabsContent value="fields" className="mt-4">
          <FieldsPanel
            fields={draft.customFields}
            disabled={!canEdit}
            onChange={(customFields) => change({ ...draft, customFields })}
          />
        </TabsContent>

        <TabsContent value="preview" className="mt-4">
          <PreviewPanel
            draft={draft}
            content={content}
            blockMap={blockMap}
            templateName={tpl.name}
            savedVersionId={dirty ? null : (detail.draft?.id ?? detail.current?.id ?? null)}
            lang={lang}
          />
        </TabsContent>

        <TabsContent value="history" className="mt-4 space-y-2">
          {detail.versions.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("docTemplates.history.empty")}</p>
          ) : (
            detail.versions.map((v) => (
              <Card key={v.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div>
                  <p className="font-medium">
                    {t("docTemplates.history.version", { n: v.versionNo })}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {v.publishedByName
                      ? t("docTemplates.history.publishedBy", {
                          date: new Date(v.publishedAt).toLocaleString(lang),
                          name: v.publishedByName,
                        })
                      : t("docTemplates.history.publishedAt", {
                          date: new Date(v.publishedAt).toLocaleString(lang),
                        })}
                  </p>
                </div>
                {canEdit && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => setRestoreId({ id: v.id, n: v.versionNo })}
                  >
                    {t("docTemplates.history.restore")}
                  </Button>
                )}
              </Card>
            ))
          )}
        </TabsContent>

        {perms.viewGenerated && (
          <TabsContent value="generated" className="mt-4">
            <GeneratedList templateId={templateId} lang={lang} />
          </TabsContent>
        )}
      </Tabs>

      <AlertDialog open={confirm !== null} onOpenChange={(v) => !v && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm === "publish"
                ? t("docTemplates.editor.publishTitle", { n: nextNo })
                : t("docTemplates.editor.discardTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "publish"
                ? t("docTemplates.editor.publishBody", { n: nextNo })
                : t("docTemplates.editor.discardBody")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("docTemplates.create.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                confirm === "publish"
                  ? publish()
                  : run(async () => {
                      await actions.discard(templateId);
                      setDirty(false);
                    }, t("docTemplates.editor.discarded"))
              }
            >
              {confirm === "publish"
                ? t("docTemplates.editor.publishConfirm")
                : t("docTemplates.editor.discard")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={restoreId !== null} onOpenChange={(v) => !v && setRestoreId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("docTemplates.history.restoreTitle", { n: restoreId?.n ?? 0 })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t("docTemplates.history.restoreBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("docTemplates.create.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                restoreId &&
                run(async () => {
                  await actions.restore(templateId, restoreId.id, revision);
                  setDirty(false);
                }, t("docTemplates.history.restored"))
              }
            >
              {t("docTemplates.history.restore")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={leave.status === "blocked"} onOpenChange={(v) => !v && leave.reset?.()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("docTemplates.editor.unsaved")}</AlertDialogTitle>
            <AlertDialogDescription>{t("docTemplates.editor.leaveConfirm")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => leave.reset?.()}>
              {t("docTemplates.editor.leaveStay")}
            </AlertDialogCancel>
            <AlertDialogAction onClick={() => leave.proceed?.()}>
              {t("docTemplates.editor.leaveDiscard")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function LayoutPanel({
  settings: s,
  onChange,
  disabled,
  blocks,
}: {
  settings: PageSettings;
  onChange: (s: PageSettings) => void;
  disabled: boolean;
  blocks: { key: string; name: string }[];
}) {
  const { t } = useT();
  const sel = <V extends string>(
    label: string,
    value: V,
    options: { value: V; label: string }[],
    set: (v: V) => void,
  ) => (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Select value={value} disabled={disabled} onValueChange={(v) => set(v as V)}>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
  const blockOptions = [
    { value: NONE, label: t("docTemplates.layout.none") },
    ...blocks.map((b) => ({ value: b.key, label: b.name })),
  ];
  const toggle = (label: string, checked: boolean, set: (v: boolean) => void) => (
    <label className="flex items-center gap-2 text-sm">
      <Switch checked={checked} disabled={disabled} onCheckedChange={set} /> {label}
    </label>
  );
  return (
    <Card className="grid gap-4 p-4 sm:grid-cols-2">
      {sel(
        t("docTemplates.layout.pageSize"),
        s.pageSize,
        (["A4", "LETTER", "LEGAL"] as const).map((v) => ({ value: v, label: v })),
        (pageSize) => onChange({ ...s, pageSize }),
      )}
      {sel(
        t("docTemplates.layout.margins"),
        s.margins,
        (["normal", "narrow", "wide"] as const).map((v) => ({
          value: v,
          label: t(`docTemplates.layout.marginsOptions.${v}`),
        })),
        (margins) => onChange({ ...s, margins }),
      )}
      {sel(
        t("docTemplates.layout.font"),
        s.font,
        (["sans", "serif"] as const).map((v) => ({
          value: v,
          label: t(`docTemplates.layout.fontOptions.${v}`),
        })),
        (font) => onChange({ ...s, font }),
      )}
      {sel(
        t("docTemplates.layout.fontSize"),
        String(s.fontSize) as "10" | "11" | "12",
        (["10", "11", "12"] as const).map((v) => ({ value: v, label: `${v} pt` })),
        (v) => onChange({ ...s, fontSize: Number(v) as 10 | 11 | 12 }),
      )}
      {sel(t("docTemplates.layout.headerBlock"), s.header.blockKey ?? NONE, blockOptions, (v) =>
        onChange({ ...s, header: { ...s.header, blockKey: v === NONE ? null : v } }),
      )}
      {sel(t("docTemplates.layout.footerBlock"), s.footer.blockKey ?? NONE, blockOptions, (v) =>
        onChange({ ...s, footer: { ...s.footer, blockKey: v === NONE ? null : v } }),
      )}
      {sel(
        t("docTemplates.layout.pageNumbers"),
        s.footer.pageNumbers,
        (["left", "center", "right", "none"] as const).map((v) => ({
          value: v,
          label: t(`docTemplates.layout.pageNumbersOptions.${v}`),
        })),
        (pageNumbers) => onChange({ ...s, footer: { ...s.footer, pageNumbers } }),
      )}
      <div className="space-y-2">
        {toggle(t("docTemplates.layout.headerLogo"), s.header.logo, (logo) =>
          onChange({ ...s, header: { ...s.header, logo } }),
        )}
        {toggle(t("docTemplates.layout.firstPageOnly"), s.header.firstPageOnly, (firstPageOnly) =>
          onChange({ ...s, header: { ...s.header, firstPageOnly } }),
        )}
        {toggle(t("docTemplates.layout.reference"), s.footer.reference, (reference) =>
          onChange({ ...s, footer: { ...s.footer, reference } }),
        )}
        {toggle(
          t("docTemplates.layout.acknowledgementNotice"),
          s.acknowledgementNotice,
          (acknowledgementNotice) => onChange({ ...s, acknowledgementNotice }),
        )}
      </div>
    </Card>
  );
}

function FieldsPanel({
  fields,
  onChange,
  disabled,
}: {
  fields: CustomField[];
  onChange: (f: CustomField[]) => void;
  disabled: boolean;
}) {
  const { t } = useT();
  const set = (i: number, patch: Partial<CustomField>) =>
    onChange(fields.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{t("docTemplates.fields.notStored")}</p>
      {fields.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("docTemplates.fields.empty")}</p>
      )}
      {fields.map((f, i) => (
        <Card key={i} className="grid gap-3 p-3 sm:grid-cols-[1fr_1fr_10rem_6rem_auto_auto]">
          <div className="space-y-1">
            <Label>{t("docTemplates.fields.key")}</Label>
            <Input
              value={f.key}
              disabled={disabled}
              aria-invalid={!CUSTOM_FIELD_KEY.test(f.key)}
              onChange={(e) =>
                set(i, { key: e.target.value.toLowerCase().replace(/[^a-z_]/g, "") })
              }
            />
          </div>
          <div className="space-y-1">
            <Label>{t("docTemplates.fields.label")}</Label>
            <Input
              value={f.label}
              maxLength={80}
              disabled={disabled}
              onChange={(e) => set(i, { label: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label>{t("docTemplates.fields.type")}</Label>
            <Select
              value={f.type}
              disabled={disabled}
              onValueChange={(v) =>
                set(i, {
                  type: v as CustomFieldType,
                  currency: v === "money" ? (f.currency ?? "ARS") : undefined,
                })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FIELD_TYPES.map((ft) => (
                  <SelectItem key={ft} value={ft}>
                    {t(`docTemplates.fields.types.${ft}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>{t("docTemplates.fields.currency")}</Label>
            <Input
              value={f.currency ?? ""}
              disabled={disabled || f.type !== "money"}
              maxLength={3}
              onChange={(e) => set(i, { currency: e.target.value.toUpperCase() })}
            />
          </div>
          <label className="flex items-end gap-2 pb-2 text-sm">
            <Switch
              checked={f.required}
              disabled={disabled}
              onCheckedChange={(required) => set(i, { required })}
            />
            {t("docTemplates.fields.required")}
          </label>
          {!disabled && (
            <Button
              variant="ghost"
              size="sm"
              className="self-end"
              aria-label={t("docTemplates.fields.remove")}
              onClick={() => onChange(fields.filter((_, j) => j !== i))}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </Card>
      ))}
      {!disabled && (
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            disabled={fields.length >= 20}
            onClick={() =>
              onChange([...fields, { key: "campo_", label: "", type: "text", required: true }])
            }
          >
            <Plus className="mr-2 h-4 w-4" /> {t("docTemplates.fields.add")}
          </Button>
          <span className="text-xs text-muted-foreground">{t("docTemplates.fields.max")}</span>
        </div>
      )}
    </div>
  );
}

function PreviewPanel({
  draft,
  content,
  blockMap,
  templateName,
  savedVersionId,
  lang,
}: {
  draft: DocDraft;
  content: DocContent;
  blockMap: Record<string, string>;
  templateName: string;
  savedVersionId: string | null;
  lang: string;
}) {
  const { t } = useT();
  const perms = useDocPermissions();
  const { orgId } = useActiveOrg();
  const today = useOrgToday();
  const { session } = useRouteContext({ from: "/dashboard" });
  const orgName =
    session.memberships.find((m) => m.organizationId === orgId)?.organizationName ?? "";
  const values = useMemo(
    () =>
      sampleValues(
        content.locale,
        { displayName: orgName, legalName: null, taxIdFormatted: "" },
        today,
        draft.customFields,
      ),
    [content.locale, orgName, today, draft.customFields],
  );
  const [employeeId, setEmployeeId] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const canReal = perms.generate;

  const download = async (withEmployee: boolean) => {
    setBusy(true);
    try {
      const r = await previewDocPdfFn({
        data: {
          locale: content.locale,
          ...(withEmployee && savedVersionId
            ? { versionId: savedVersionId, employeeId }
            : { draft, templateName }),
        },
      });
      downloadBase64Pdf(r.fileName, r.base64);
      toast.success(t("docTemplates.preview.downloaded", { count: r.pages }));
      for (const w of r.warnings) toast.warning(t(`docTemplates.errors.${w}`, { chars: "" }));
    } catch (e) {
      toast.error(docErrorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  const sheetBody = expandBlocks(content.body, blockMap);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{t("docTemplates.preview.notice")}</p>
      <div className="flex flex-wrap items-end gap-3">
        <Button variant="outline" disabled={busy} onClick={() => download(false)}>
          <Download className="mr-2 h-4 w-4" /> {t("docTemplates.preview.samplePdf")}
        </Button>
        {canReal && (
          <Suspense fallback={null}>
            <EmployeePicker value={employeeId} onChange={setEmployeeId} />
            <Button
              variant="outline"
              disabled={busy || !employeeId || !savedVersionId}
              title={!savedVersionId ? t("docTemplates.preview.needsSave") : undefined}
              onClick={() => download(true)}
            >
              <Download className="mr-2 h-4 w-4" /> {t("docTemplates.preview.employeePdf")}
            </Button>
          </Suspense>
        )}
      </div>
      {!perms.generate && (
        <p className="text-xs text-muted-foreground">{t("docTemplates.preview.noPermission")}</p>
      )}
      <div className="doc-sheet" data-font={draft.settings.font} lang={lang}>
        {draft.settings.header.blockKey && blockMap[draft.settings.header.blockKey] && (
          <TemplateBodyPreview body={blockMap[draft.settings.header.blockKey]} values={values} />
        )}
        <h2 className="mb-3 text-lg font-semibold">
          {content.title.replace(/\{\{([a-z_]+)\}\}/g, (m, k: string) => values[k] ?? m)}
        </h2>
        <div className="doc-sheet-body">
          <TemplateBodyPreview body={sheetBody} values={values} />
        </div>
        <div className="doc-sheet-footer">
          {draft.settings.footer.blockKey && blockMap[draft.settings.footer.blockKey] && (
            <TemplateBodyPreview body={blockMap[draft.settings.footer.blockKey]} values={values} />
          )}
          {draft.settings.footer.pageNumbers !== "none" && (
            <p style={{ textAlign: draft.settings.footer.pageNumbers }}>
              {t("docTemplates.preview.page")}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function EmployeePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useT();
  const { rows } = usePayrollModel();
  const active = rows.filter((r) => r.stage !== "exited");
  return (
    <div className="min-w-[14rem] space-y-1.5">
      <Label>{t("docTemplates.preview.employee")}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger>
          <SelectValue placeholder={t("docTemplates.preview.pickEmployee")} />
        </SelectTrigger>
        <SelectContent>
          {active.map((r) => (
            <SelectItem key={r.id} value={r.id}>
              {r.fullName}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function GeneratedList({ templateId, lang }: { templateId: string; lang: string }) {
  const { t } = useT();
  const q = useGeneratedDocuments({ templateId });
  const rows = q.data ?? [];
  if (!q.isLoading && rows.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("docTemplates.generated.empty")}</p>;
  }
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/40 text-left">
          <tr>
            <th className="px-3 py-2">{t("docTemplates.generated.columns.date")}</th>
            <th className="px-3 py-2">{t("docTemplates.generated.columns.person")}</th>
            <th className="px-3 py-2">{t("docTemplates.generated.columns.title")}</th>
            <th className="px-3 py-2">{t("docTemplates.generated.columns.version")}</th>
            <th className="px-3 py-2">{t("docTemplates.generated.columns.mode")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t">
              <td className="px-3 py-2">{new Date(r.createdAt).toLocaleDateString(lang)}</td>
              <td className="px-3 py-2">{r.employeeName ?? "—"}</td>
              <td className="px-3 py-2">{r.title}</td>
              <td className="px-3 py-2">{r.versionNo ? `v${r.versionNo}` : "—"}</td>
              <td className="px-3 py-2">{t(`docTemplates.generated.modes.${r.mode}`)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
