/**
 * "Documentos" tab of the templates screen (B16 T7): company document templates, HUMA models
 * not adopted yet (with the legal notice) and the create dialog.
 */
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { AlertTriangle, FileText, Lock, Plus, RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
import {
  DOC_CATEGORY_SLUGS,
  docCategoryLabelBySlug,
  type DocCategorySlug,
} from "@/lib/doc-categories";
import {
  useDocPermissions,
  useDocTemplateActions,
  useDocTemplates,
} from "@/lib/doc-templates/hooks";
import type { DocLocale } from "@/lib/doc-templates/types";
import { docErrorText } from "./shared";

export function DocTemplateList() {
  const { t, lang } = useT();
  const locale: DocLocale = lang === "en" ? "en" : "es";
  const perms = useDocPermissions();
  const q = useDocTemplates(locale);
  const actions = useDocTemplateActions();
  const navigate = useNavigate();
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const open = (id: string) =>
    navigate({ to: "/dashboard/document-templates/$templateId", params: { templateId: id } });

  const adopt = async (key: string) => {
    setBusy(key);
    try {
      const { id } = await actions.copy(key, locale);
      open(id);
    } catch (e) {
      toast.error(docErrorText(t, e));
    } finally {
      setBusy(null);
    }
  };

  if (q.isLoading) {
    return <Card className="p-8 text-center text-muted-foreground">…</Card>;
  }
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
  const data = q.data ?? { templates: [], catalog: [] };
  const templates = data.templates.filter((x) => showArchived || !x.archived);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{t("docTemplates.list.title")}</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t("docTemplates.list.subtitle")}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <Switch checked={showArchived} onCheckedChange={setShowArchived} />
            {t("docTemplates.list.showArchived")}
          </label>
          {perms.editTemplates && (
            <Button onClick={() => setCreating(true)}>
              <Plus className="mr-2 h-4 w-4" /> {t("docTemplates.list.new")}
            </Button>
          )}
        </div>
      </div>

      {templates.length === 0 ? (
        <Card className="p-8 text-center">
          <FileText className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
          <p className="font-medium">{t("docTemplates.list.empty")}</p>
          <p className="text-sm text-muted-foreground">{t("docTemplates.list.emptyHint")}</p>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {templates.map((tpl) => (
            <Card
              key={tpl.id}
              role="button"
              tabIndex={0}
              onClick={() => open(tpl.id)}
              onKeyDown={(e) => e.key === "Enter" && open(tpl.id)}
              className="cursor-pointer space-y-2 p-4 transition hover:border-primary/50"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium">{tpl.name}</p>
                {tpl.currentUsesSensitive && (
                  <Lock
                    className="h-4 w-4 shrink-0 text-muted-foreground"
                    aria-label={t("docTemplates.list.sensitive")}
                  />
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {docCategoryLabelBySlug(tpl.category, t)}
                {tpl.currentLocales.length > 0 &&
                  ` · ${tpl.currentLocales.map((l) => l.toUpperCase()).join(" / ")}`}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {tpl.currentVersionNo ? (
                  <Badge variant="secondary">v{tpl.currentVersionNo}</Badge>
                ) : (
                  <Badge variant="outline">{t("docTemplates.list.notPublished")}</Badge>
                )}
                {tpl.hasDraft && tpl.currentVersionNo !== null && (
                  <Badge variant="outline">{t("docTemplates.list.draftPending")}</Badge>
                )}
                {tpl.archived && (
                  <Badge variant="destructive">{t("docTemplates.list.archived")}</Badge>
                )}
                {tpl.generatedCount > 0 && (
                  <Badge variant="outline">
                    {t("docTemplates.list.columns.generated")}: {tpl.generatedCount}
                  </Badge>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {perms.editTemplates && data.catalog.length > 0 && (
        <div className="space-y-3">
          <div>
            <h3 className="flex items-center gap-2 font-semibold">
              <Sparkles className="h-4 w-4" /> {t("docTemplates.list.catalogTitle")}
            </h3>
            <p className="text-sm text-muted-foreground">{t("docTemplates.list.catalogHint")}</p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-3.5 w-3.5" /> {t("docTemplates.list.legalNotice")}
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.catalog.map((c) => (
              <Card key={c.key} className="flex flex-col justify-between gap-3 p-4">
                <div>
                  <p className="font-medium">{c.name}</p>
                  <p className="text-sm text-muted-foreground">{c.description}</p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => adopt(c.key)}
                >
                  {t("docTemplates.list.adopt")}
                </Button>
              </Card>
            ))}
          </div>
        </div>
      )}

      <CreateDialog open={creating} onOpenChange={setCreating} onCreated={open} locale={locale} />
    </div>
  );
}

function CreateDialog({
  open,
  onOpenChange,
  onCreated,
  locale,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCreated: (id: string) => void;
  locale: DocLocale;
}) {
  const { t } = useT();
  const actions = useDocTemplateActions();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<DocCategorySlug>("employment");
  const [defaultLocale, setDefaultLocale] = useState<DocLocale>(locale);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      const { id } = await actions.create({
        name: name.trim(),
        description: description.trim() || undefined,
        category,
        defaultLocale,
      });
      onOpenChange(false);
      onCreated(id);
    } catch (e) {
      toast.error(docErrorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("docTemplates.create.title")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="dt-name" required>
              {t("docTemplates.create.name")}
            </Label>
            <Input
              id="dt-name"
              value={name}
              maxLength={120}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dt-desc">{t("docTemplates.create.description")}</Label>
            <Textarea
              id="dt-desc"
              value={description}
              maxLength={500}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{t("docTemplates.create.category")}</Label>
              <Select value={category} onValueChange={(v) => setCategory(v as DocCategorySlug)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DOC_CATEGORY_SLUGS.map((s) => (
                    <SelectItem key={s} value={s}>
                      {docCategoryLabelBySlug(s, t)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{t("docTemplates.create.defaultLocale")}</Label>
              <Select value={defaultLocale} onValueChange={(v) => setDefaultLocale(v as DocLocale)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="es">{t("docTemplates.locales.es")}</SelectItem>
                  <SelectItem value="en">{t("docTemplates.locales.en")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("docTemplates.create.cancel")}
          </Button>
          <Button disabled={busy || !name.trim()} onClick={submit}>
            {t("docTemplates.create.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
