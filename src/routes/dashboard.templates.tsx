import { createFileRoute, useRouteContext } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { PageTitle } from "@/components/page-title";
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { UseTemplateDialog, type MailTemplate } from "@/components/use-template-dialog";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SimulatedBadge } from "@/components/email-sandbox/sandbox-copy";
import { SANDBOX_REASON } from "@/lib/email-sandbox/model";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/ui/required-mark";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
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
  Plus,
  Eye,
  Pencil,
  Rocket,
  Save,
  Copy,
  X,
  FileText,
  Mail,
  Trash2,
  Sparkles,
  History,
  LayoutTemplate,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { MailTemplateVersions, SendTestButton } from "@/components/templates/mail-template-extras";
import { useTemplateBlocks } from "@/lib/doc-templates/hooks";
import { DocTemplateList } from "@/components/doc-templates/doc-template-list";
import { TemplateBlocksPanel } from "@/components/doc-templates/template-blocks-panel";
import { translate, useT } from "@/lib/i18n";
import { useModuleAccess } from "@/lib/people/hooks";
import { clearLegacyTemplateStorage } from "@/lib/legacy-storage";
import {
  useEmailHistory,
  useEmailTemplateActions,
  useEmailTemplates,
} from "@/lib/email-templates/hooks";
import {
  emailTemplateErrorCode,
  type EmailHistoryRow,
  type TemplateRef,
} from "@/lib/email-templates/types";
import { TEMPLATE_VARIABLES } from "@/lib/email-templates/variables";
import { isHtmlBody, htmlToText } from "@/lib/email-templates/rich-text";
import { TemplateBodyPreview } from "@/components/templates/template-body-preview";
import { parseTemplatesSearch, templatesTab, type TemplatesTab } from "@/lib/templates-search";

/** TipTap is only needed to edit: separate chunk, loaded on demand. */
const RichTemplateEditor = lazy(() => import("@/components/templates/rich-template-editor"));

export const Route = createFileRoute("/dashboard/templates")({
  head: () => humaHead(translate("templates.head.title"), translate("templates.head.description")),
  // The tab is in the URL so the document template editor's "Volver" lands on Documentos.
  validateSearch: parseTemplatesSearch,
  component: Templates,
});

const VIOLET = "#3A1747";

/** One row of the list: a template of the company or a catalog entry not copied yet. */
type Template = MailTemplate & {
  key: string;
  desc: string;
  kind: "original" | "copy" | "huma";
  catalog: boolean;
  huma: boolean;
};

const SAMPLE = {
  nombre: "Sofía",
  apellido: "Almeida",
  empresa: "HUMA",
  puesto: "Product Designer",
  area: "Diseño",
  fecha: "12/07/2026",
  hora: "10:00",
  ubicacion: "Oficina Palermo",
  nombre_evento: "Kick-off Q3",
  enlace_encuesta: "https://huma.app/e/clima-q3",
  enlace_evento: "https://huma.app/ev/kickoff",
  logo_empresa: "[Logo empresa]",
  firma_rrhh: "Equipo de RRHH · HUMA",
};

function renderPreview(text: string) {
  return text.replace(
    /\{\{(\w+)\}\}/g,
    (_, k) => (SAMPLE as Record<string, string>)[k] ?? `{{${k}}}`,
  );
}

/** True when a body (rich or plain) has visible text. */
function hasBodyText(body: string): boolean {
  return (isHtmlBody(body) ? htmlToText(body) : body).trim().length > 0;
}

type NewTemplateStep = "menu" | "from-existing" | "from-huma";

/** Editor state: `ref` null = a new template (saved with create). */
type Draft = { ref: TemplateRef | null; name: string; subject: string; body: string };

function Templates() {
  const { t: tr } = useT();
  const access = useModuleAccess();
  const canEdit = access.templates === "edit";
  const { session } = useRouteContext({ from: "/dashboard" });
  const role = session.memberships.find(
    (m) => m.organizationId === session.activeOrganizationId,
  )?.role;
  const isAdmin = role === "owner" || role === "admin";
  const { tab: searchTab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const tab = templatesTab(searchTab, isAdmin);

  useEffect(() => clearLegacyTemplateStorage(), []);

  const { data, isLoading, error, refetch } = useEmailTemplates();
  const actions = useEmailTemplateActions();
  const items = useMemo<Template[]>(
    () => [
      ...data.templates.map((x) => ({
        key: `t:${x.id}`,
        ref: { templateId: x.id },
        name: x.name,
        desc: x.catalogDesc ?? (x.category || tr("templates.list.ownTemplate")),
        subject: x.subject,
        body: x.body,
        kind: x.kind,
        catalog: false,
        huma: x.kind === "huma",
      })),
      ...data.catalog
        .filter((c) => !c.huma)
        .map((c) => ({
          key: `c:${c.key}`,
          ref: { sourceKey: c.key },
          name: c.name,
          desc: c.desc,
          subject: c.subject,
          body: c.body,
          kind: "original" as const,
          catalog: true,
          huma: false,
        })),
    ],
    [data, tr],
  );
  const humaModels = useMemo(() => data.catalog.filter((c) => c.huma), [data]);

  const [using, setUsing] = useState<MailTemplate | null>(null);
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  // B16: saved content of the open template (test sends use the saved version).
  const [savedKey, setSavedKey] = useState("");
  const mailEmitted = useRef(false);
  const blocksQ = useTemplateBlocks(canEdit);
  const editorBlocks = useMemo(
    () =>
      (blocksQ.data ?? []).filter((b) => !b.archived).map((b) => ({ key: b.key, name: b.name })),
    [blocksQ.data],
  );

  const [newOpen, setNewOpen] = useState(false);
  const [newStep, setNewStep] = useState<NewTemplateStep>("menu");

  const [deleteRef, setDeleteRef] = useState<TemplateRef | null>(null);

  const fail = (err: unknown) =>
    toast.error(tr(`templates.send.errors.${emailTemplateErrorCode(err)}`));

  const openTemplate = (item: Template, m: "view" | "edit") => {
    setDraft({ ref: item.ref, name: item.name, subject: item.subject, body: item.body });
    mailEmitted.current = false;
    setSavedKey(`${item.name}|${item.subject}|${item.body}`);
    setMode(m);
  };
  const closeModal = () => setDraft(null);

  const saveDraft = async () => {
    if (!draft || saving) return;
    const fields = { name: draft.name, subject: draft.subject, body: draft.body };
    setSaving(true);
    try {
      if (draft.ref) await actions.update(draft.ref, fields);
      else await actions.create(fields);
      toast.success(tr("templates.toast.saved"));
      closeModal();
    } catch (err) {
      fail(err);
    } finally {
      setSaving(false);
    }
  };
  /** Duplicate = editor with a new (unsaved) copy. */
  const duplicateDraft = () => {
    if (!draft) return;
    setDraft({ ...draft, ref: null, name: tr("templates.copyOf", { name: draft.name }) });
    setMode("edit");
    toast.success(tr("templates.toast.duplicated"));
  };

  const openNewMenu = () => {
    setNewStep("menu");
    setNewOpen(true);
  };
  const closeNewMenu = () => {
    setNewOpen(false);
    setNewStep("menu");
  };

  const startNew = (d: Omit<Draft, "ref">) => {
    closeNewMenu();
    setDraft({ ref: null, ...d });
    setMode("edit");
  };

  const createFromScratch = () =>
    startNew({
      name: tr("templates.newDefaults.name"),
      subject: tr("templates.newDefaults.subject"),
      body: tr("templates.newDefaults.body"),
    });

  const createFrom = (source: { name: string; subject: string; body: string }) =>
    startNew({
      name: tr("templates.copyOf", { name: source.name }),
      subject: source.subject,
      body: source.body,
    });

  const confirmDelete = async () => {
    if (!deleteRef) return;
    const ref = deleteRef;
    setDeleteRef(null);
    try {
      await actions.archive(ref);
      toast.success(tr("templates.toast.deleted"));
    } catch (err) {
      fail(err);
    }
  };

  const previewSubject = useMemo(() => (draft ? renderPreview(draft.subject) : ""), [draft]);
  const bodyEmpty = draft !== null && !hasBodyText(draft.body);
  const failed = !isLoading && !!error;

  const list = (
    <div className="space-y-6">
      {canEdit && (
        <button
          type="button"
          onClick={openNewMenu}
          className="flex w-full items-center gap-4 rounded-2xl border-2 border-dashed border-primary/40 bg-primary/5 px-5 py-5 text-left transition-all hover:border-primary hover:bg-primary/10"
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
            <Plus className="h-5 w-5" />
          </span>
          <span>
            <span className="block text-base font-bold uppercase tracking-tight">
              {tr("templates.newTemplateCta")}
            </span>
            <span className="block text-xs text-muted-foreground">
              {tr("templates.newTemplateCtaHint")}
            </span>
          </span>
        </button>
      )}

      <Card className="p-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {tr("templates.availableVariables")}
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {TEMPLATE_VARIABLES.map((v) => (
            <code
              key={v}
              className="rounded-md bg-muted px-2 py-0.5 text-[11px]"
            >{`{{${v}}}`}</code>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">
          {tr("templates.list.variablesNote")}
        </p>
      </Card>

      {isLoading && <p className="text-sm text-muted-foreground">{tr("templates.list.loading")}</p>}
      {failed && (
        <Card className="flex items-center justify-between gap-3 p-4 text-sm">
          <span>{tr("templates.list.loadError")}</span>
          <Button size="sm" variant="outline" onClick={() => void refetch()}>
            {tr("templates.list.retry")}
          </Button>
        </Card>
      )}

      <div className="space-y-2">
        {items.map((t) => (
          <Card
            key={t.key}
            className="flex flex-wrap items-center gap-4 p-4 transition-shadow hover:shadow-sm"
          >
            <div
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl"
              style={{ background: "#A9C9EE", color: VIOLET }}
            >
              <Mail className="h-4 w-4" />
            </div>
            <div className="min-w-[12rem] flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-base font-semibold">{t.name}</p>
                {t.kind === "copy" ? (
                  <Badge variant="secondary" className="text-[10px]">
                    {tr("templates.badgeCopy")}
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[10px] border-primary/40 text-primary">
                    {tr("templates.badgeMain")}
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">{t.desc}</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={() => openTemplate(t, "view")}
              >
                <Eye className="h-3.5 w-3.5" /> {tr("templates.actions.view")}
              </Button>
              {canEdit && (
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  onClick={() => openTemplate(t, "edit")}
                >
                  <Pencil className="h-3.5 w-3.5" /> {tr("templates.actions.edit")}
                </Button>
              )}
              <Button size="sm" className="gap-1.5" onClick={() => setUsing(t)}>
                <Rocket className="h-3.5 w-3.5" /> {tr("templates.actions.use")}
              </Button>
              {canEdit && (
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 text-destructive hover:text-destructive"
                  onClick={() => setDeleteRef(t.ref)}
                >
                  <Trash2 className="h-3.5 w-3.5" /> {tr("templates.actions.delete")}
                </Button>
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );

  if (access.templates === "none") {
    return (
      <Card className="p-8 text-center text-muted-foreground">
        {tr("shell.noModuleAccess", { module: tr("shell.nav.templates") })}
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <PageTitle>{tr("templates.title")}</PageTitle>
        <p className="text-sm text-muted-foreground">{tr("templates.subtitle")}</p>
      </div>

      <Tabs
        value={tab}
        onValueChange={(next) =>
          void navigate({
            search: { tab: next === "templates" ? undefined : (next as TemplatesTab) },
            replace: true,
          })
        }
      >
        <TabsList>
          <TabsTrigger value="templates">{tr("templates.tabs.templates")}</TabsTrigger>
          <TabsTrigger value="documents">{tr("docTemplates.list.tab")}</TabsTrigger>
          <TabsTrigger value="blocks">{tr("docTemplates.list.blocksTab")}</TabsTrigger>
          {isAdmin && <TabsTrigger value="history">{tr("templates.tabs.history")}</TabsTrigger>}
        </TabsList>
        <TabsContent value="templates" className="mt-4">
          {list}
        </TabsContent>
        <TabsContent value="documents" className="mt-4">
          <DocTemplateList />
        </TabsContent>
        <TabsContent value="blocks" className="mt-4">
          <TemplateBlocksPanel />
        </TabsContent>
        {isAdmin && (
          <TabsContent value="history" className="mt-4">
            <SendHistory />
          </TabsContent>
        )}
      </Tabs>

      {/* Modal: view/edit template */}
      <Dialog open={draft !== null} onOpenChange={(v) => !v && closeModal()}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle className="uppercase tracking-tight flex items-center gap-2">
              <FileText className="h-5 w-5" />{" "}
              {mode === "edit"
                ? tr("templates.editor.editTitle")
                : tr("templates.editor.viewTitle")}
            </DialogTitle>
          </DialogHeader>
          {draft && (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="mail-template-name"
                    className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                  >
                    {tr("templates.editor.name")}
                    {mode === "edit" && <RequiredMark />}
                  </label>
                  <Input
                    id="mail-template-name"
                    value={draft.name}
                    maxLength={120}
                    disabled={mode === "view"}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="mail-template-subject"
                    className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                  >
                    {tr("templates.editor.subject")}
                    {mode === "edit" && <RequiredMark />}
                  </label>
                  <Input
                    id="mail-template-subject"
                    value={draft.subject}
                    maxLength={200}
                    disabled={mode === "view"}
                    onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {tr("templates.editor.body")}
                    {mode === "edit" && <RequiredMark />}
                  </label>
                  {mode === "edit" ? (
                    <Suspense
                      fallback={
                        <div className="grid min-h-[19rem] place-items-center rounded-lg border border-border bg-muted/20 text-xs text-muted-foreground">
                          {tr("templates.editor.loading")}
                        </div>
                      }
                    >
                      <RichTemplateEditor
                        value={draft.body}
                        variables={TEMPLATE_VARIABLES}
                        blocks={editorBlocks}
                        ariaLabel={tr("templates.editor.body")}
                        required
                        onChange={(body) =>
                          setDraft((d) => {
                            if (!d) return d;
                            // First emit = the editor's normalized HTML of the saved body.
                            if (!mailEmitted.current) {
                              mailEmitted.current = true;
                              if (savedKey === `${d.name}|${d.subject}|${d.body}`)
                                setSavedKey(`${d.name}|${d.subject}|${body}`);
                            }
                            return { ...d, body };
                          })
                        }
                      />
                    </Suspense>
                  ) : (
                    <div className="max-h-[50vh] overflow-y-auto rounded-lg border border-border bg-muted/20 px-4 py-3">
                      <TemplateBodyPreview body={draft.body} values={{}} />
                    </div>
                  )}
                  {mode === "edit" && bodyEmpty && (
                    <p className="text-xs text-destructive">{tr("templates.editor.empty")}</p>
                  )}
                </div>
                {mode === "edit" && (
                  <p className="text-[11px] text-muted-foreground">
                    {tr("templates.editor.variablesHint")}
                  </p>
                )}
                {draft.ref && "templateId" in draft.ref && (
                  <MailTemplateVersions
                    templateId={draft.ref.templateId}
                    canRestore={mode === "edit" && canEdit}
                    onRestore={(v) =>
                      setDraft((d) =>
                        d ? { ...d, name: v.name, subject: v.subject, body: v.body } : d,
                      )
                    }
                  />
                )}
              </div>

              <div className="rounded-xl border border-border bg-muted/20 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {tr("templates.editor.preview")}
                </p>
                <div className="mt-3 rounded-lg border border-border bg-background p-4 shadow-sm">
                  <p className="text-xs text-muted-foreground">{tr("templates.editor.subject")}</p>
                  <p className="font-semibold">{previewSubject}</p>
                  <div className="my-3 h-px bg-border" />
                  <TemplateBodyPreview body={draft.body} values={SAMPLE} />
                </div>
              </div>
            </div>
          )}
          <DialogFooter className="flex-wrap gap-2">
            <Button variant="ghost" onClick={closeModal} className="gap-1.5">
              <X className="h-4 w-4" /> {tr("templates.actions.cancel")}
            </Button>
            {canEdit && draft?.ref && (
              <Button variant="outline" onClick={duplicateDraft} className="gap-1.5">
                <Copy className="h-4 w-4" /> {tr("templates.actions.duplicate")}
              </Button>
            )}
            {canEdit && draft?.ref && "templateId" in draft.ref && (
              <SendTestButton
                templateId={draft.ref.templateId}
                dirty={savedKey !== `${draft.name}|${draft.subject}|${draft.body}`}
              />
            )}
            {mode === "edit" && canEdit && (
              <Button
                onClick={saveDraft}
                disabled={saving || bodyEmpty || !draft?.name.trim() || !draft?.subject.trim()}
                className="gap-1.5"
              >
                <Save className="h-4 w-4" /> {tr("templates.actions.saveChanges")}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: new template (3 options) */}
      <Dialog open={newOpen} onOpenChange={(v) => !v && closeNewMenu()}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="uppercase tracking-tight">
              {tr("templates.newMenu.title")}
            </DialogTitle>
            <DialogDescription>{tr("templates.newMenu.description")}</DialogDescription>
          </DialogHeader>

          {newStep === "menu" && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={createFromScratch}
                className="flex w-full items-center gap-3 rounded-xl border border-border p-4 text-left transition-colors hover:border-primary hover:bg-primary/5"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <Sparkles className="h-4.5 w-4.5" />
                </span>
                <span className="flex-1">
                  <span className="block text-sm font-semibold">
                    {tr("templates.newMenu.scratchTitle")}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {tr("templates.newMenu.scratchHint")}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </button>

              <button
                type="button"
                onClick={() => setNewStep("from-existing")}
                className="flex w-full items-center gap-3 rounded-xl border border-border p-4 text-left transition-colors hover:border-primary hover:bg-primary/5"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <History className="h-4.5 w-4.5" />
                </span>
                <span className="flex-1">
                  <span className="block text-sm font-semibold">
                    {tr("templates.newMenu.existingTitle")}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {tr("templates.newMenu.existingHint")}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </button>

              <button
                type="button"
                onClick={() => setNewStep("from-huma")}
                className="flex w-full items-center gap-3 rounded-xl border border-border p-4 text-left transition-colors hover:border-primary hover:bg-primary/5"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <LayoutTemplate className="h-4.5 w-4.5" />
                </span>
                <span className="flex-1">
                  <span className="block text-sm font-semibold">
                    {tr("templates.newMenu.humaTitle")}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {tr("templates.newMenu.humaHint")}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>
          )}

          {newStep === "from-existing" && (
            <div className="space-y-2">
              <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
                {items.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => createFrom(t)}
                    className="flex w-full items-center gap-3 rounded-lg border border-border p-3 text-left transition-colors hover:border-primary hover:bg-primary/5"
                  >
                    <Mail className="h-4 w-4 shrink-0 text-primary" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{t.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{t.desc}</span>
                    </span>
                  </button>
                ))}
              </div>
              <Button variant="ghost" size="sm" onClick={() => setNewStep("menu")}>
                {tr("templates.actions.back")}
              </Button>
            </div>
          )}

          {newStep === "from-huma" && (
            <div className="space-y-2">
              <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
                {humaModels.length === 0 && (
                  <p className="text-xs text-muted-foreground">{tr("templates.list.humaEmpty")}</p>
                )}
                {humaModels.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => {
                      // A HUMA model is copied into the company when it is saved (update by key).
                      closeNewMenu();
                      setDraft({
                        ref: { sourceKey: t.key },
                        name: t.name,
                        subject: t.subject,
                        body: t.body,
                      });
                      setMode("edit");
                      toast.success(tr("templates.toast.humaAdded"));
                    }}
                    className="flex w-full items-center gap-3 rounded-lg border border-border p-3 text-left transition-colors hover:border-primary hover:bg-primary/5"
                  >
                    <LayoutTemplate className="h-4 w-4 shrink-0 text-primary" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{t.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{t.desc}</span>
                    </span>
                  </button>
                ))}
              </div>
              <Button variant="ghost" size="sm" onClick={() => setNewStep("menu")}>
                {tr("templates.actions.back")}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <UseTemplateDialog template={using} onClose={() => setUsing(null)} />

      {/* Delete (archive) confirmation */}
      <AlertDialog open={deleteRef !== null} onOpenChange={(v) => !v && setDeleteRef(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tr("templates.deleteDialog.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {tr("templates.deleteDialog.archiveDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tr("templates.actions.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void confirmDelete()}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {tr("templates.deleteDialog.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

const STATUS_STYLE: Record<EmailHistoryRow["status"], string> = {
  queued: "bg-muted text-foreground",
  sending: "bg-muted text-foreground",
  sent: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100",
  failed: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-100",
  suppressed: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100",
  suppressed_env: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100",
};

const KNOWN_KINDS = new Set([
  "invitation",
  "preboarding_link",
  "document_reminder",
  "preboarding_submitted",
  "template",
  "automation",
  "lead_notification",
]);

/** Send history of the company (owner/admin): no body, no params. */
function SendHistory() {
  const { t, lang } = useT();
  const q = useEmailHistory(true);
  const rows = q.data?.rows ?? [];
  const fmt = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleString(lang === "en" ? "en-US" : "es-AR", {
          dateStyle: "short",
          timeStyle: "short",
        })
      : "";

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{t("templates.history.subtitle")}</p>
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5"
          onClick={() => void q.refetch()}
          disabled={q.isFetching}
        >
          <RefreshCw className="h-3.5 w-3.5" /> {t("templates.history.refresh")}
        </Button>
      </div>
      {q.isLoading && (
        <p className="text-sm text-muted-foreground">{t("templates.list.loading")}</p>
      )}
      {q.error && !q.isLoading && (
        <p className="text-sm text-muted-foreground">{t("templates.history.loadError")}</p>
      )}
      {!q.isLoading && !q.error && rows.length === 0 && (
        <Card className="p-6 text-center text-sm text-muted-foreground">
          {t("templates.history.empty")}
        </Card>
      )}
      {rows.length > 0 && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-3 py-2">{t("templates.history.columns.date")}</th>
                <th className="px-3 py-2">{t("templates.history.columns.mail")}</th>
                <th className="px-3 py-2">{t("templates.history.columns.recipient")}</th>
                <th className="px-3 py-2">{t("templates.history.columns.status")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-border last:border-0">
                  <td className="whitespace-nowrap px-3 py-2 text-xs">{fmt(r.createdAt)}</td>
                  <td className="px-3 py-2">
                    {r.templateName ??
                      t(`templates.history.kinds.${KNOWN_KINDS.has(r.kind) ? r.kind : "other"}`)}
                  </td>
                  <td className="px-3 py-2">
                    <span className="block">{r.recipientName ?? "—"}</span>
                    {r.toAddress && (
                      <span className="block text-xs text-muted-foreground">{r.toAddress}</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {r.lastErrorCode === SANDBOX_REASON ? (
                      <SimulatedBadge outboxId={r.id} />
                    ) : (
                      <span
                        className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLE[r.status]}`}
                      >
                        {t(`templates.history.status.${r.status}`)}
                      </span>
                    )}
                    {r.suppressed && (
                      <span className="mt-1 block text-[11px] text-amber-700 dark:text-amber-300">
                        {t("templates.history.suppressedAddress")}
                      </span>
                    )}
                    {r.status === "sent" && r.sentAt && (
                      <span className="mt-1 block text-[11px] text-muted-foreground">
                        {fmt(r.sentAt)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
