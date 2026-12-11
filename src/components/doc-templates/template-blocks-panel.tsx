/**
 * "Bloques" tab of the templates screen (B16 T7, decision 33): reusable company blocks shared by
 * mails and documents. Only the company variables; no block inside a block.
 */
import { Suspense, lazy, useState } from "react";
import { Archive, ArchiveRestore, Pencil, Plus, Puzzle, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TemplateBodyPreview } from "@/components/templates/template-body-preview";
import { useT } from "@/lib/i18n";
import { BLOCK_KEY } from "@/lib/email-templates/rich-text";
import { BLOCK_VARIABLES } from "@/lib/doc-templates/variables";
import {
  useDocPermissions,
  useDocTemplateActions,
  useTemplateBlocks,
} from "@/lib/doc-templates/hooks";
import type { TemplateBlockKind, TemplateBlockRow } from "@/lib/doc-templates/types";
import { blockVariableGroups, docErrorText } from "./shared";

const RichTemplateEditor = lazy(() => import("@/components/templates/rich-template-editor"));
const KINDS: TemplateBlockKind[] = ["signature", "legal_footer", "header", "custom"];

type Editing = {
  id: string | null;
  key: string;
  kind: TemplateBlockKind;
  name: string;
  body: string;
};

export function TemplateBlocksPanel() {
  const { t } = useT();
  const perms = useDocPermissions();
  const q = useTemplateBlocks();
  const actions = useDocTemplateActions();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [archiving, setArchiving] = useState<TemplateBlockRow | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      await actions.saveBlock(editing.id, {
        key: editing.key,
        kind: editing.kind,
        name: editing.name.trim(),
        body: editing.body,
      });
      toast.success(t("docTemplates.blocks.saved"));
      setEditing(null);
    } catch (e) {
      toast.error(docErrorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  const toggleArchive = async (b: TemplateBlockRow) => {
    try {
      await actions.archiveBlock(b.id, !b.archived);
    } catch (e) {
      toast.error(docErrorText(t, e));
    }
    setArchiving(null);
  };

  if (q.error) {
    return (
      <Card role="alert" className="space-y-3 p-8 text-center">
        <p className="text-muted-foreground">{t("docTemplates.list.loadError")}</p>
        <Button variant="outline" onClick={() => q.refetch()}>
          <RefreshCw className="mr-2 h-4 w-4" /> {t("docTemplates.list.retry")}
        </Button>
      </Card>
    );
  }
  const blocks = q.data ?? [];
  const valid =
    editing &&
    BLOCK_KEY.test(editing.key) &&
    editing.name.trim().length > 0 &&
    editing.body.replace(/<[^>]+>/g, "").trim().length > 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{t("docTemplates.blocks.title")}</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t("docTemplates.blocks.subtitle")}
          </p>
        </div>
        {perms.editTemplates && (
          <Button
            onClick={() => setEditing({ id: null, key: "", kind: "signature", name: "", body: "" })}
          >
            <Plus className="mr-2 h-4 w-4" /> {t("docTemplates.blocks.new")}
          </Button>
        )}
      </div>
      {!q.isLoading && blocks.length === 0 && (
        <Card className="p-8 text-center text-muted-foreground">
          <Puzzle className="mx-auto mb-2 h-8 w-8" />
          {t("docTemplates.blocks.empty")}
        </Card>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {blocks.map((b) => (
          <Card key={b.id} className="space-y-2 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-medium">{b.name}</p>
                <p className="text-xs text-muted-foreground">
                  <code>{b.key}</code> · {t(`docTemplates.blocks.kinds.${b.kind}`)}
                </p>
              </div>
              {b.archived && <Badge variant="outline">{t("docTemplates.blocks.archived")}</Badge>}
            </div>
            <div className="max-h-32 overflow-hidden rounded border border-border bg-muted/20 p-2">
              <TemplateBodyPreview body={b.body} values={{}} />
            </div>
            {perms.editTemplates && (
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setEditing({ id: b.id, key: b.key, kind: b.kind, name: b.name, body: b.body })
                  }
                >
                  <Pencil className="mr-1.5 h-3.5 w-3.5" /> {t("docTemplates.blocks.edit")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => (b.archived ? toggleArchive(b) : setArchiving(b))}
                >
                  {b.archived ? (
                    <ArchiveRestore className="mr-1.5 h-3.5 w-3.5" />
                  ) : (
                    <Archive className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  {b.archived
                    ? t("docTemplates.blocks.unarchive")
                    : t("docTemplates.blocks.archive")}
                </Button>
              </div>
            )}
          </Card>
        ))}
      </div>

      <Dialog open={editing !== null} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{editing?.id ? editing.name : t("docTemplates.blocks.new")}</DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="blk-key" required>
                    {t("docTemplates.blocks.key")}
                  </Label>
                  <Input
                    id="blk-key"
                    value={editing.key}
                    disabled={editing.id !== null}
                    maxLength={40}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        key: e.target.value.toLowerCase().replace(/[^a-z_]/g, ""),
                      })
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    {t("docTemplates.blocks.keyHint")}
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label>{t("docTemplates.blocks.kind")}</Label>
                  <Select
                    value={editing.kind}
                    onValueChange={(v) => setEditing({ ...editing, kind: v as TemplateBlockKind })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {KINDS.map((k) => (
                        <SelectItem key={k} value={k}>
                          {t(`docTemplates.blocks.kinds.${k}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="blk-name" required>
                    {t("docTemplates.blocks.name")}
                  </Label>
                  <Input
                    id="blk-name"
                    value={editing.name}
                    maxLength={80}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label required>{t("docTemplates.blocks.body")}</Label>
                <Suspense fallback={<div className="min-h-[12rem] rounded-lg border" />}>
                  <RichTemplateEditor
                    key={editing.id ?? "new"}
                    value={editing.body}
                    onChange={(html) => setEditing((cur) => (cur ? { ...cur, body: html } : cur))}
                    variables={BLOCK_VARIABLES}
                    variableGroups={blockVariableGroups(t)}
                    ariaLabel={t("docTemplates.blocks.body")}
                    required
                  />
                </Suspense>
                <p className="text-xs text-muted-foreground">
                  {t("docTemplates.blocks.variablesHint")}
                </p>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              {t("docTemplates.blocks.cancel")}
            </Button>
            <Button disabled={busy || !valid} onClick={save}>
              {t("docTemplates.blocks.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={archiving !== null} onOpenChange={(v) => !v && setArchiving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("docTemplates.blocks.archiveTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("docTemplates.blocks.archiveBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("docTemplates.blocks.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => archiving && toggleArchive(archiving)}>
              {t("docTemplates.blocks.archive")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
