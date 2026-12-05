import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState, type DragEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CheckCircle2, Clock, FileText, Loader2, Plus, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { HumaLogo } from "@/components/huma-logo";
import {
  DOC_CATEGORY_SLUGS,
  docCategoryLabelBySlug,
  type DocCategorySlug,
} from "@/lib/doc-categories";
import { PREBOARDING_FILE_TYPES, acceptAttr, precheckFile } from "@/lib/files/limits";
import { toFormData } from "@/lib/files/to-form-data";
import { fileErrorCode, type FileErrorCode } from "@/lib/files/types";
import {
  consentPreboardingFn,
  resolvePreboardingFn,
  submitPreboardingFn,
  uploadPreboardingFileFn,
} from "@/lib/preboarding.functions";
import { PREBOARDING_CONSENT_VERSION } from "@/lib/preboarding/consent";
import {
  PREBOARDING_TOKEN_MAX,
  PREBOARDING_TOKEN_MIN,
  submitPreboardingInput,
  type PreboardingPersonal,
  type PreboardingSensitive,
  type ResolvedPreboarding,
} from "@/lib/preboarding/schemas";
import {
  DOCUMENT_TYPES,
  EMERGENCY_RELATIONS,
  LANGUAGE_CODES,
  type DocumentType,
  type EmergencyRelation,
  type LanguageCode,
} from "@/lib/people/types";
import { translate, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type LoaderResult = ResolvedPreboarding | { status: "error" };
type OkLink = Extract<ResolvedPreboarding, { status: "ok" }>;

export const Route = createFileRoute("/preboarding/$token")({
  // Public route: the token is checked server-side (SSR on first load) by a rate-limited RPC.
  // The page only learns the first name, the organization name and the link limits: no ids
  // and no stored personal data (the page is write-only for the link holder).
  loader: async ({ params }): Promise<LoaderResult> => {
    const { token } = params;
    if (token.length < PREBOARDING_TOKEN_MIN || token.length > PREBOARDING_TOKEN_MAX) {
      return { status: "invalid" };
    }
    try {
      return await resolvePreboardingFn({ data: { token } });
    } catch {
      return { status: "error" };
    }
  },
  component: PreboardingPage,
  head: () => ({
    meta: [
      { title: translate("preboarding.meta.title") },
      {
        name: "description",
        content: translate("preboarding.meta.description"),
      },
      // The URL carries the link token. Hardening only: requests issued before this tag
      // (the root's font stylesheet) keep the browser default, which already strips the path
      // cross-origin; the real control is a Referrer-Policy response header (headers work).
      // Also keeps the page out of search indexes.
      { name: "referrer", content: "no-referrer" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});

function PreboardingPage() {
  const { t } = useT();
  const router = useRouter();
  const resolved = Route.useLoaderData();
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    setRetrying(true);
    try {
      await router.invalidate();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="min-h-screen bg-muted/30 px-4 py-10">
      <div className="mx-auto max-w-2xl">
        <div className="mb-8 flex justify-center">
          <HumaLogo />
        </div>

        {resolved.status === "error" ? (
          <MessageCard
            title={t("preboarding.error.title")}
            description={t("preboarding.error.description")}
          >
            <Button className="mt-6" onClick={retry} disabled={retrying}>
              {retrying ? t("preboarding.error.retrying") : t("preboarding.error.retry")}
            </Button>
          </MessageCard>
        ) : resolved.status === "completed" ? (
          <MessageCard
            icon={<CheckCircle2 className="h-8 w-8" />}
            title={t("preboarding.completed.title")}
            description={t("preboarding.completed.description")}
          />
        ) : resolved.status === "rate_limited" ? (
          <MessageCard
            icon={<Clock className="h-8 w-8" />}
            title={t("preboarding.rateLimited.title")}
            description={t("preboarding.rateLimited.description")}
          >
            <Button className="mt-6" variant="outline" onClick={retry} disabled={retrying}>
              {retrying ? t("preboarding.error.retrying") : t("preboarding.error.retry")}
            </Button>
          </MessageCard>
        ) : resolved.status === "ok" ? (
          <PreboardingFlow link={resolved as OkLink} />
        ) : (
          <MessageCard
            title={t("preboarding.invalid.title")}
            description={t("preboarding.invalid.description")}
          />
        )}
      </div>
    </div>
  );
}

function MessageCard({
  icon,
  title,
  description,
  children,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <Card className="p-10 text-center">
      {icon && (
        <div className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-300">
          {icon}
        </div>
      )}
      <h1 className="text-2xl font-black tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{description}</p>
      {children}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Flow: consent → form (personal data + uploads) → done
// ---------------------------------------------------------------------------

type Stage = "consent" | "form" | "done";
type TriState = "" | "yes" | "no";

type PendingFile = {
  id: string;
  file: File;
  name: string;
  category: DocCategorySlug;
  /** Uploaded in this session: a retry never sends it again. */
  done: boolean;
};

type Contact = { name: string; relation: EmergencyRelation | ""; phone: string };

type PersonalForm = {
  personalEmail: string;
  phone: string;
  nationality: string;
  residenceCountry: string;
  hasChildren: TriState;
  childrenCount: string;
  nativeLanguage: LanguageCode | "";
  secondaryLanguages: LanguageCode[];
  hasUniversity: TriState;
  career: string;
};

type SensitiveForm = {
  documentType: DocumentType | "";
  documentNumber: string;
  cuil: string;
  contacts: Contact[];
};

const EMPTY_PERSONAL: PersonalForm = {
  personalEmail: "",
  phone: "",
  nationality: "",
  residenceCountry: "",
  hasChildren: "",
  childrenCount: "",
  nativeLanguage: "",
  secondaryLanguages: [],
  hasUniversity: "",
  career: "",
};

const EMPTY_SENSITIVE: SensitiveForm = {
  documentType: "",
  documentNumber: "",
  cuil: "",
  contacts: [],
};

const MAX_CONTACTS = 5;

/** Field name → i18n key of its inline error (anything else: generic "invalid"). */
const FIELD_ERROR_KEY: Record<string, string> = {
  personalEmail: "preboarding.fieldErrors.personalEmail",
  phone: "preboarding.fieldErrors.phone",
  childrenCount: "preboarding.fieldErrors.childrenCount",
  documentNumber: "preboarding.fieldErrors.documentNumber",
  cuil: "preboarding.fieldErrors.cuil",
  emergencyContacts: "preboarding.fieldErrors.contact",
};

/**
 * Only filled fields are sent: an omitted key leaves the stored value untouched (design 5.4),
 * so an empty input never wipes what HR already entered.
 */
function buildPayload(
  personal: PersonalForm,
  sensitive: SensitiveForm,
  collectSensitive: boolean,
): {
  personal: PreboardingPersonal;
  sensitive?: PreboardingSensitive;
  incompleteContacts: boolean;
} {
  const p: PreboardingPersonal = {};
  const text = (v: string) => v.trim();
  if (text(personal.personalEmail)) p.personalEmail = text(personal.personalEmail);
  if (text(personal.phone)) p.phone = text(personal.phone);
  if (text(personal.nationality)) p.nationality = text(personal.nationality);
  if (text(personal.residenceCountry)) p.residenceCountry = text(personal.residenceCountry);
  if (personal.hasChildren === "yes") {
    p.hasChildren = true;
    if (text(personal.childrenCount)) p.childrenCount = Number(text(personal.childrenCount));
  } else if (personal.hasChildren === "no") {
    // Clears a count HR may have stored (DB check: has_children or children_count is null).
    p.hasChildren = false;
    p.childrenCount = null;
  }
  if (personal.nativeLanguage) p.nativeLanguage = personal.nativeLanguage;
  if (personal.secondaryLanguages.length) p.secondaryLanguages = personal.secondaryLanguages;
  if (personal.hasUniversity === "yes") {
    p.hasUniversity = true;
    if (text(personal.career)) p.career = text(personal.career);
  } else if (personal.hasUniversity === "no") {
    p.hasUniversity = false;
    p.career = null;
  }

  if (!collectSensitive) return { personal: p, incompleteContacts: false };

  const s: PreboardingSensitive = {};
  if (sensitive.documentType) s.documentType = sensitive.documentType;
  if (text(sensitive.documentNumber)) s.documentNumber = text(sensitive.documentNumber);
  if (text(sensitive.cuil)) s.cuil = text(sensitive.cuil);
  const touched = sensitive.contacts.filter((c) => text(c.name) || c.relation || text(c.phone));
  const incompleteContacts = touched.some((c) => !text(c.name) || !c.relation || !text(c.phone));
  if (touched.length && !incompleteContacts) {
    s.emergencyContacts = touched.map((c) => ({
      name: text(c.name),
      relation: c.relation as EmergencyRelation,
      phone: text(c.phone),
    }));
  }
  return {
    personal: p,
    sensitive: Object.keys(s).length ? s : undefined,
    incompleteContacts,
  };
}

function baseName(name: string): string {
  return name.replace(/\.[^.]+$/, "").slice(0, 200);
}

function PreboardingFlow({ link }: { link: OkLink }) {
  const { token } = Route.useParams();
  const { t, lang } = useT();
  const router = useRouter();
  const [stage, setStage] = useState<Stage>(link.consented ? "form" : "consent");

  // --- consent -------------------------------------------------------------
  const [accepted, setAccepted] = useState(false);
  const [consenting, setConsenting] = useState(false);

  // --- form ----------------------------------------------------------------
  const [personal, setPersonal] = useState<PersonalForm>(EMPTY_PERSONAL);
  const [sensitive, setSensitive] = useState<SensitiveForm>(EMPTY_SENSITIVE);
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  // Link limits from the loader, reduced locally as uploads succeed.
  const [uploadsLeft, setUploadsLeft] = useState(link.uploadsRemaining);
  const [bytesLeft, setBytesLeft] = useState(link.bytesRemaining);

  const pending = files.filter((f) => !f.done);

  /** Shared handling of codes that change the page state, then the error toast. */
  const handleError = async (code: FileErrorCode) => {
    if (code === "consent_outdated") {
      window.location.reload();
      return;
    }
    if (code === "consent_required") {
      setAccepted(false);
      setStage("consent");
    }
    toast.error(t(`files.errors.${code}`));
    // The link died meanwhile (revoked, expired, completed elsewhere): the loader shows why.
    if (code === "link_invalid") await router.invalidate();
  };

  const giveConsent = async () => {
    if (!accepted || consenting) return;
    setConsenting(true);
    try {
      await consentPreboardingFn({
        data: {
          token,
          accepted: true,
          consentVersion: PREBOARDING_CONSENT_VERSION,
          locale: lang,
        },
      });
      setStage("form");
    } catch (error) {
      await handleError(fileErrorCode(error));
    } finally {
      setConsenting(false);
    }
  };

  const addFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    let slots = uploadsLeft - pending.length;
    let bytes = bytesLeft - pending.reduce((sum, f) => sum + f.file.size, 0);
    const added: PendingFile[] = [];
    const errors = new Set<FileErrorCode>();
    for (const file of Array.from(list)) {
      const code = precheckFile(file, PREBOARDING_FILE_TYPES);
      if (code) {
        errors.add(code);
        continue;
      }
      if (slots <= 0 || file.size > bytes) {
        errors.add("quota_exceeded");
        continue;
      }
      slots -= 1;
      bytes -= file.size;
      added.push({
        id: crypto.randomUUID(),
        file,
        name: baseName(file.name),
        category: "personal",
        done: false,
      });
    }
    for (const code of errors) toast.error(t(`files.errors.${code}`));
    if (added.length) setFiles((prev) => [...prev, ...added]);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (!busy) addFiles(e.dataTransfer.files);
  };

  const updateFile = (id: string, patch: Partial<PendingFile>) =>
    setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  const removeFile = (id: string) => setFiles((prev) => prev.filter((f) => f.id !== id));

  const setP = <K extends keyof PersonalForm>(key: K, value: PersonalForm[K]) =>
    setPersonal((prev) => ({ ...prev, [key]: value }));
  const setS = <K extends keyof SensitiveForm>(key: K, value: SensitiveForm[K]) =>
    setSensitive((prev) => ({ ...prev, [key]: value }));
  const setContact = (i: number, patch: Partial<Contact>) =>
    setS(
      "contacts",
      sensitive.contacts.map((c, j) => (j === i ? { ...c, ...patch } : c)),
    );

  const submit = async () => {
    if (busy) return;
    if (pending.some((f) => !f.name.trim())) {
      toast.error(t("preboarding.toast.nameRequired"));
      return;
    }
    const payload = buildPayload(personal, sensitive, link.collectSensitive);
    // Validate the form before any upload, so a typo never burns the link's upload quota.
    const errors: Record<string, string> = {};
    if (payload.incompleteContacts) errors.emergencyContacts = FIELD_ERROR_KEY.emergencyContacts;
    const parsed = submitPreboardingInput.safeParse({
      token,
      personal: payload.personal,
      sensitive: payload.sensitive,
    });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = String(issue.path[1] ?? "");
        errors[field] =
          FIELD_ERROR_KEY[field] ??
          (issue.code === "too_big" ? "preboarding.fieldErrors.tooLong" : "files.errors.invalid");
      }
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      toast.error(t("preboarding.flow.reviewFields"));
      return;
    }
    const hasData = Object.keys(payload.personal).length > 0 || payload.sensitive !== undefined;
    if (!hasData && files.length === 0) {
      toast.error(t("preboarding.flow.emptySubmit"));
      return;
    }

    setBusy(true);
    try {
      for (const f of pending) {
        setUploadingId(f.id);
        try {
          await uploadPreboardingFileFn({
            data: toFormData({ token, name: f.name.trim(), category: f.category }, f.file),
          });
        } catch (error) {
          await handleError(fileErrorCode(error));
          return;
        }
        updateFile(f.id, { done: true });
        setUploadsLeft((n) => Math.max(0, n - 1));
        setBytesLeft((n) => Math.max(0, n - f.file.size));
      }
      setUploadingId(null);
      try {
        await submitPreboardingFn({
          data: { token, personal: payload.personal, sensitive: payload.sensitive },
        });
      } catch (error) {
        const code = fileErrorCode(error);
        if (code === "duplicate_document") {
          setFieldErrors({ documentNumber: "files.errors.duplicate_document" });
        }
        await handleError(code);
        return;
      }
      setStage("done");
      toast.success(t("preboarding.toast.submitted"));
    } finally {
      setUploadingId(null);
      setBusy(false);
    }
  };

  if (stage === "done") {
    return (
      <MessageCard
        icon={<CheckCircle2 className="h-8 w-8" />}
        title={t("preboarding.success.title")}
        description={t("preboarding.success.description")}
      />
    );
  }

  if (stage === "consent") {
    return (
      <Card className="p-8">
        <h1 className="text-2xl font-black tracking-tight">
          {t("preboarding.form.welcome", { name: link.firstName })}
        </h1>
        <h2 className="mt-6 text-sm font-bold uppercase tracking-wider">
          {t("preboarding.consent.title")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("preboarding.consent.intro")}</p>
        <div className="mt-4 rounded-xl border border-border bg-muted/30 p-4 text-sm leading-relaxed">
          {t("consent.preboarding.text", { orgName: link.orgName })}
        </div>
        <div className="mt-4 flex items-start gap-3">
          <Checkbox
            id="preboarding-consent"
            checked={accepted}
            onCheckedChange={(v) => setAccepted(v === true)}
            className="mt-0.5"
          />
          <Label htmlFor="preboarding-consent" className="text-sm leading-snug">
            {t("consent.preboarding.checkbox")}
          </Label>
        </div>
        <Button
          className="mt-6 w-full"
          size="lg"
          onClick={giveConsent}
          disabled={!accepted || consenting}
        >
          {consenting ? t("preboarding.consent.saving") : t("preboarding.consent.continue")}
        </Button>
      </Card>
    );
  }

  const err = (field: string) =>
    fieldErrors[field] ? <p className="text-xs text-rose-600">{t(fieldErrors[field])}</p> : null;
  const yesNo = (value: TriState, onChange: (v: TriState) => void, id: string) => (
    <Select value={value || undefined} onValueChange={(v) => onChange(v as TriState)}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue placeholder={t("preboarding.flow.select")} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="yes">{t("preboarding.flow.yes")}</SelectItem>
        <SelectItem value="no">{t("preboarding.flow.no")}</SelectItem>
      </SelectContent>
    </Select>
  );
  const canAddFiles = !busy && uploadsLeft - pending.length > 0;

  return (
    <Card className="p-8">
      <h1 className="text-2xl font-black tracking-tight">
        {t("preboarding.form.welcome", { name: link.firstName })}
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">{t("preboarding.flow.intro")}</p>
      <p className="mt-1 text-xs text-muted-foreground">{t("preboarding.flow.writeOnlyHint")}</p>

      <fieldset disabled={busy} className="contents">
        {/* Personal data */}
        <Section title={t("preboarding.flow.personalTitle")}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="pb-email" label={t("preboarding.fields.personalEmail")}>
              <Input
                id="pb-email"
                type="email"
                autoComplete="email"
                maxLength={255}
                value={personal.personalEmail}
                onChange={(e) => setP("personalEmail", e.target.value)}
                aria-invalid={Boolean(fieldErrors.personalEmail)}
              />
              {err("personalEmail")}
            </Field>
            <Field id="pb-phone" label={t("preboarding.fields.phone")}>
              <Input
                id="pb-phone"
                type="tel"
                autoComplete="tel"
                maxLength={40}
                value={personal.phone}
                onChange={(e) => setP("phone", e.target.value)}
                aria-invalid={Boolean(fieldErrors.phone)}
              />
              {err("phone")}
            </Field>
            <Field id="pb-nationality" label={t("preboarding.fields.nationality")}>
              <Input
                id="pb-nationality"
                maxLength={60}
                value={personal.nationality}
                onChange={(e) => setP("nationality", e.target.value)}
              />
              {err("nationality")}
            </Field>
            <Field id="pb-residence" label={t("preboarding.fields.residenceCountry")}>
              <Input
                id="pb-residence"
                autoComplete="country-name"
                maxLength={60}
                value={personal.residenceCountry}
                onChange={(e) => setP("residenceCountry", e.target.value)}
              />
              {err("residenceCountry")}
            </Field>
            <Field id="pb-children" label={t("preboarding.fields.hasChildren")}>
              {yesNo(personal.hasChildren, (v) => setP("hasChildren", v), "pb-children")}
            </Field>
            {personal.hasChildren === "yes" && (
              <Field id="pb-children-count" label={t("preboarding.fields.childrenCount")}>
                <Input
                  id="pb-children-count"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={30}
                  value={personal.childrenCount}
                  onChange={(e) => setP("childrenCount", e.target.value)}
                  aria-invalid={Boolean(fieldErrors.childrenCount)}
                />
                {err("childrenCount")}
              </Field>
            )}
            <Field id="pb-native" label={t("preboarding.fields.nativeLanguage")}>
              <Select
                value={personal.nativeLanguage || undefined}
                onValueChange={(v) => setP("nativeLanguage", v as LanguageCode)}
              >
                <SelectTrigger id="pb-native" className="w-full">
                  <SelectValue placeholder={t("preboarding.flow.select")} />
                </SelectTrigger>
                <SelectContent>
                  {LANGUAGE_CODES.map((code) => (
                    <SelectItem key={code} value={code}>
                      {t(`preboarding.languages.${code}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field id="pb-university" label={t("preboarding.fields.hasUniversity")}>
              {yesNo(personal.hasUniversity, (v) => setP("hasUniversity", v), "pb-university")}
            </Field>
            {personal.hasUniversity === "yes" && (
              <Field id="pb-career" label={t("preboarding.fields.career")}>
                <Input
                  id="pb-career"
                  maxLength={120}
                  value={personal.career}
                  onChange={(e) => setP("career", e.target.value)}
                />
                {err("career")}
              </Field>
            )}
          </div>
          <div className="mt-4 space-y-2">
            <p className="text-sm font-medium">{t("preboarding.fields.secondaryLanguages")}</p>
            <div className="flex flex-wrap gap-2">
              {LANGUAGE_CODES.map((code) => {
                const on = personal.secondaryLanguages.includes(code);
                return (
                  <Button
                    key={code}
                    type="button"
                    size="sm"
                    variant={on ? "default" : "outline"}
                    aria-pressed={on}
                    onClick={() =>
                      setP(
                        "secondaryLanguages",
                        on
                          ? personal.secondaryLanguages.filter((c) => c !== code)
                          : [...personal.secondaryLanguages, code],
                      )
                    }
                  >
                    {t(`preboarding.languages.${code}`)}
                  </Button>
                );
              })}
            </div>
          </div>
        </Section>

        {link.collectSensitive && (
          <>
            <Section title={t("preboarding.flow.sensitiveTitle")}>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field id="pb-doc-type" label={t("preboarding.fields.documentType")}>
                  <Select
                    value={sensitive.documentType || undefined}
                    onValueChange={(v) => setS("documentType", v as DocumentType)}
                  >
                    <SelectTrigger id="pb-doc-type" className="w-full">
                      <SelectValue placeholder={t("preboarding.flow.select")} />
                    </SelectTrigger>
                    <SelectContent>
                      {DOCUMENT_TYPES.map((type) => (
                        <SelectItem key={type} value={type}>
                          {t(`preboarding.documentTypes.${type}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field id="pb-doc-number" label={t("preboarding.fields.documentNumber")}>
                  <Input
                    id="pb-doc-number"
                    maxLength={15}
                    value={sensitive.documentNumber}
                    onChange={(e) => setS("documentNumber", e.target.value)}
                    aria-invalid={Boolean(fieldErrors.documentNumber)}
                  />
                  {err("documentNumber")}
                </Field>
                <Field id="pb-cuil" label={t("preboarding.fields.cuil")}>
                  <Input
                    id="pb-cuil"
                    maxLength={13}
                    placeholder="20-12345678-9"
                    value={sensitive.cuil}
                    onChange={(e) => setS("cuil", e.target.value)}
                    aria-invalid={Boolean(fieldErrors.cuil)}
                  />
                  {err("cuil")}
                </Field>
              </div>
            </Section>

            <Section title={t("preboarding.flow.emergencyTitle")}>
              <div className="space-y-3">
                {sensitive.contacts.map((c, i) => (
                  <div
                    key={i}
                    className="grid items-end gap-3 rounded-xl border border-border p-3 sm:grid-cols-[1fr_160px_1fr_auto]"
                  >
                    <Field id={`pb-contact-name-${i}`} label={t("preboarding.fields.contactName")}>
                      <Input
                        id={`pb-contact-name-${i}`}
                        maxLength={100}
                        value={c.name}
                        onChange={(e) => setContact(i, { name: e.target.value })}
                      />
                    </Field>
                    <Field
                      id={`pb-contact-relation-${i}`}
                      label={t("preboarding.fields.contactRelation")}
                    >
                      <Select
                        value={c.relation || undefined}
                        onValueChange={(v) => setContact(i, { relation: v as EmergencyRelation })}
                      >
                        <SelectTrigger id={`pb-contact-relation-${i}`} className="w-full">
                          <SelectValue placeholder={t("preboarding.flow.select")} />
                        </SelectTrigger>
                        <SelectContent>
                          {EMERGENCY_RELATIONS.map((r) => (
                            <SelectItem key={r} value={r}>
                              {t(`preboarding.relations.${r}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field
                      id={`pb-contact-phone-${i}`}
                      label={t("preboarding.fields.contactPhone")}
                    >
                      <Input
                        id={`pb-contact-phone-${i}`}
                        type="tel"
                        maxLength={40}
                        value={c.phone}
                        onChange={(e) => setContact(i, { phone: e.target.value })}
                      />
                    </Field>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9"
                      onClick={() =>
                        setS(
                          "contacts",
                          sensitive.contacts.filter((_, j) => j !== i),
                        )
                      }
                      aria-label={t("preboarding.flow.removeContact")}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
                {err("emergencyContacts")}
                {sensitive.contacts.length < MAX_CONTACTS && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={() =>
                      setS("contacts", [
                        ...sensitive.contacts,
                        { name: "", relation: "", phone: "" },
                      ])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" /> {t("preboarding.flow.addContact")}
                  </Button>
                )}
              </div>
            </Section>
          </>
        )}

        {/* Documents */}
        <Section title={t("preboarding.flow.documentsTitle")}>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (canAddFiles) setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            className={cn(
              "flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-8 text-center transition-colors",
              dragOver ? "border-primary bg-primary/5" : "border-border",
            )}
          >
            <Upload className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-medium">{t("preboarding.flow.dropTitle")}</p>
            <p className="text-xs text-muted-foreground">{t("preboarding.form.dropHint")}</p>
            <p className="text-xs text-muted-foreground">
              {t("files.hints.preboardingTypes")} · {t("files.hints.maxSize")}
            </p>
            {canAddFiles ? (
              <label>
                <input
                  type="file"
                  accept={acceptAttr(PREBOARDING_FILE_TYPES)}
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    addFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
                <span className="mt-2 inline-flex cursor-pointer items-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium hover:bg-accent">
                  {t("preboarding.form.chooseFiles")}
                </span>
              </label>
            ) : null}
            <p className="text-xs font-medium text-muted-foreground" data-testid="uploads-left">
              {uploadsLeft - pending.length > 0
                ? t("preboarding.flow.uploadsRemaining", { count: uploadsLeft - pending.length })
                : t("preboarding.flow.noUploadsLeft")}
            </p>
          </div>

          {files.length > 0 && (
            <ul className="mt-4 space-y-3">
              {files.map((f) => (
                <li
                  key={f.id}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3"
                >
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                    {uploadingId === f.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : f.done ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <FileText className="h-4 w-4" />
                    )}
                  </div>
                  {f.done ? (
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{f.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {docCategoryLabelBySlug(f.category, t)} · {t("preboarding.flow.uploaded")}
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="min-w-0 flex-1 space-y-2">
                        <Input
                          value={f.name}
                          maxLength={200}
                          onChange={(e) => updateFile(f.id, { name: e.target.value })}
                          placeholder={t("preboarding.form.docNamePlaceholder")}
                          aria-label={t("preboarding.form.docNamePlaceholder")}
                        />
                        <Select
                          value={f.category}
                          onValueChange={(v) =>
                            updateFile(f.id, { category: v as DocCategorySlug })
                          }
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {DOC_CATEGORY_SLUGS.map((slug) => (
                              <SelectItem key={slug} value={slug}>
                                {docCategoryLabelBySlug(slug, t)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 shrink-0"
                        onClick={() => removeFile(f.id)}
                        aria-label={t("preboarding.form.removeFile")}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>
      </fieldset>

      <Button className="mt-8 w-full" size="lg" onClick={submit} disabled={busy}>
        {busy
          ? uploadingId
            ? t("preboarding.flow.uploading")
            : t("preboarding.flow.submitting")
          : t("preboarding.form.submit")}
      </Button>
    </Card>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-sm font-bold uppercase tracking-wider">{title}</h2>
      {children}
    </section>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm">
        {label}
      </Label>
      {children}
    </div>
  );
}
