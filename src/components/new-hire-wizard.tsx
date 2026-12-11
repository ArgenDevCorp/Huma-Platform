// Shared new-hire form: Payroll ("Agregar nuevo colaborador") and
// Records ("Crear nuevo legajo") open exactly this wizard.
import { useEffect, useId, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { UploadCloud, X, Plus, Pencil } from "lucide-react";
import { DOC_CATEGORIES, slugFromCategory } from "@/lib/doc-categories";
import { RECORD_FILE_TYPES, acceptAttr, precheckFile } from "@/lib/files/limits";
import { useFileActions } from "@/lib/files/hooks";
import type { FileErrorCode } from "@/lib/files/types";
import {
  useEmployeeDrafts,
  useModuleAccess,
  useNextFileNumber,
  useOrgCatalog,
  useOrgToday,
  usePayrollModel,
} from "@/lib/people/hooks";
import { PeopleActionError, usePeopleActions } from "@/lib/people/actions";
import { cuilSchema } from "@/lib/people/schemas";
import { fromLabel } from "@/lib/people/mapping";
import type { HireInput } from "@/lib/people/schemas";
import { peopleErrorCode, type DraftPayload, type ModuleAccess } from "@/lib/people/types";
import { toast } from "sonner";
import { useNavigate } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { RequiredLegend, RequiredMark } from "@/components/ui/required-mark";
import { useT } from "@/lib/i18n";
import { resolveWorkEmail } from "@/lib/people/work-email";

const STEPS = [
  "newHire.steps.jobInfo",
  "newHire.steps.personalInfo",
  "newHire.steps.emergencyContact",
  "newHire.steps.documents",
  "newHire.steps.review",
] as const;

const MODALITIES = ["Presencial", "Híbrido", "Remoto"];
const CONTRACT_TYPES = [
  "Relación de dependencia",
  "Monotributo – Contractor",
  "Plazo fijo",
  "Pasantía",
  "Otro",
];
const WORK_SCHEDULES = ["Full time", "Part time"];
// Stored values stay in Spanish; only the displayed label is translated.
const DOC_TYPES = ["DNI", "Pasaporte", "Otro"];
const DOC_TYPE_LABELS: Record<string, string> = {
  DNI: "newHire.docTypes.dni",
  Pasaporte: "newHire.docTypes.passport",
  Otro: "newHire.docTypes.other",
};
const COUNTRIES = [
  "Argentina",
  "Chile",
  "México",
  "Colombia",
  "Perú",
  "Ecuador",
  "Uruguay",
  "España",
  "Portugal",
  "Brasil",
  "Otro",
];
const GENDERS = ["Femenino", "Masculino", "No binario", "Prefiero no decirlo", "Otro"];
const GENDER_LABELS: Record<string, string> = {
  Femenino: "newHire.genders.female",
  Masculino: "newHire.genders.male",
  "No binario": "newHire.genders.nonBinary",
  "Prefiero no decirlo": "newHire.genders.preferNotToSay",
  Otro: "newHire.genders.other",
};
const RELATIONSHIPS = ["Madre", "Padre", "Pareja", "Hermano/a", "Hijo/a", "Amigo/a", "Otro"];
const LANGUAGES = ["Español", "Inglés", "Portugués", "Francés", "Alemán", "Italiano"];
const PHONE_CODES = ["+54", "+56", "+52", "+57", "+51", "+593", "+598", "+34", "+351", "+55"];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Emergency = { name: string; relation: string; phone: string };
// file: the actual file; it is not stored in the draft (only name and folder).
type DocFile = { name: string; category: string; file?: File };

type Form = {
  role: string;
  dept: string;
  /** Employee uuid of the direct lead ("" when none picked). */
  lead: string;
  /** Text shown in the lead input; resolves to `lead` when it matches an active person. */
  leadName: string;
  modality: string;
  joined: string;
  contractType: string;
  workSchedule: string;
  email: string;
  firstName: string;
  lastName: string;
  docType: string;
  docNumber: string;
  cuil: string;
  birthday: string;
  nationality: string;
  country: string;
  gender: string;
  genderOther: string;
  phoneCode: string;
  phone: string;
  personalEmail: string;
  hasChildren: boolean;
  childrenCount: string;
  nativeLanguage: string;
  secondaryLanguages: string[];
  hasUniversity: boolean;
  career: string;
  selfComplete: boolean;
  emergency: Emergency[];
  docs: DocFile[];
  startOnboarding: boolean;
};

/** A saved wizard draft (server row): the form without file blobs, plus its id. */
export type Draft = Form & { id: string; updatedAt: string };

/** A pending-drafts list entry: the server only sends name and role. */
type DraftSummary = Partial<Pick<Form, "firstName" | "lastName" | "role">> & {
  id: string;
  updatedAt: string;
};

/** Who may do what in the wizard (design 2.2: sensitive data needs records:edit). */
function wizardAccess(access: ModuleAccess) {
  return {
    canEdit: access.payroll === "edit" || access.records === "edit",
    canSensitive: access.records === "edit",
  };
}

const STEP1_ERRORS = ["email", "lead", "modality", "contractType", "workSchedule"];

const emptyForm = (today: string): Form => ({
  role: "",
  dept: "",
  lead: "",
  leadName: "",
  modality: "",
  joined: today,
  contractType: "",
  workSchedule: "Full time",
  email: "",
  firstName: "",
  lastName: "",
  docType: "DNI",
  docNumber: "",
  cuil: "",
  birthday: "",
  nationality: "",
  country: "",
  gender: "",
  genderOther: "",
  phoneCode: "+54",
  phone: "",
  personalEmail: "",
  hasChildren: false,
  childrenCount: "",
  nativeLanguage: "Español",
  secondaryLanguages: [],
  hasUniversity: false,
  career: "",
  selfComplete: false,
  emergency: [],
  docs: [],
  startOnboarding: false,
});

/** Options list that always allows typing a new one if the one you want is not there. */
function Combo({
  id,
  value,
  onChange,
  options,
  placeholder,
  onBlur,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder?: string;
  onBlur?: () => void;
}) {
  return (
    <>
      <Input
        id={id}
        list={`${id}-options`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        placeholder={placeholder}
        autoComplete="off"
      />
      <datalist id={`${id}-options`}>
        {options.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </>
  );
}

function Field({
  label,
  required,
  error,
  children,
  className,
}: {
  label: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
  className?: string;
}) {
  // The label is a <span> (the controls are Combos, Selects and Inputs), so the field is a
  // labelled group: screen readers announce the label and its "(obligatorio)" on entering it.
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId} className={cn("space-y-1.5", className)}>
      <span
        id={labelId}
        className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
      >
        {label}
        {required && <RequiredMark />}
      </span>
      {children}
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}

export type RecruitingHireWorkflow = {
  initial: Pick<Form, "firstName" | "lastName" | "personalEmail" | "role">;
  canStartOnboarding: boolean;
  confirm: (input: HireInput) => Promise<{ id: string; fileNumber: string }>;
  describeError: (error: unknown) => string;
};

export function NewHireWizard({
  open,
  onOpenChange,
  draft,
  recruiting,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  draft?: Draft | null;
  recruiting?: RecruitingHireWorkflow;
}) {
  const { t } = useT();
  const today = useOrgToday();
  const navigate = useNavigate();
  const actions = usePeopleActions();
  const fileActions = useFileActions();
  const { canEdit, canSensitive } = wizardAccess(useModuleAccess());
  const { all, active } = usePayrollModel();
  const catalog = useOrgCatalog();
  const initialForm = () =>
    draft ? formFromDraft(draft) : { ...emptyForm(today), ...recruiting?.initial };
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<Form>(initialForm);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [discardOpen, setDiscardOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [recruitingError, setRecruitingError] = useState<string>();
  // Values the server rejected as duplicates; the error shows while the field still holds them.
  const [dupEmail, setDupEmail] = useState("");
  const [dupDoc, setDupDoc] = useState("");
  // Self-complete hires: mail the preboarding link to the personal address (B4 T4).
  const [mailPreboarding, setMailPreboarding] = useState(true);

  // Display only: the real number is assigned by the database when hiring.
  const fileNumber = useNextFileNumber(open && canEdit) ?? "—";

  const roles = catalog.positions;
  const areas = useMemo(
    () => catalog.departments.map((d) => d.name).sort((a, b) => a.localeCompare(b)),
    [catalog.departments],
  );
  // Leads are active people: the input shows a label, the form keeps the employee uuid.
  // Repeated names get the file number so each label points to one person.
  const leadOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of active) counts.set(p.name, (counts.get(p.name) ?? 0) + 1);
    return active
      .map((p) => ({
        id: p.id,
        dept: p.dept,
        label: (counts.get(p.name) ?? 0) > 1 ? `${p.name} (${p.fileNumber})` : p.name,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [active]);
  const leadByLabel = useMemo(
    () => new Map(leadOptions.map((o) => [o.label, o.id])),
    [leadOptions],
  );
  const leadRequired = leadOptions.length > 0;
  const showSensitive = canSensitive && !form.selfComplete;

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const touch = (k: string) => setTouched((t) => ({ ...t, [k]: true }));
  const setLead = (label: string) =>
    setForm((f) => ({ ...f, leadName: label, lead: leadByLabel.get(label) ?? "" }));

  // A resumed draft keeps its lead only while that person is still active.
  useEffect(() => {
    if (form.lead && !leadOptions.some((o) => o.id === form.lead))
      setForm((f) => ({ ...f, lead: leadByLabel.get(f.leadName) ?? "" }));
  }, [form.lead, leadOptions, leadByLabel]);

  const existingEmails = useMemo(
    () => new Set(all.map((p) => p.email.toLowerCase()).filter(Boolean)),
    [all],
  );
  // PL-04: a cancelled hire keeps its work email; the person comes back by reopening it.
  const cancelledEmails = useMemo(
    () =>
      new Set(
        all
          .filter((p) => p.hireCancelled)
          .map((p) => p.email.toLowerCase())
          .filter(Boolean),
      ),
    [all],
  );

  // ---- per-field validations ----
  const errors: Record<string, string> = {};
  // Only what the user typed: never a generated address on a guessed domain.
  const corpEmail = resolveWorkEmail(form.email) ?? "";
  if (form.email && !EMAIL_RE.test(form.email)) errors.email = t("newHire.errors.invalidEmail");
  else if (
    corpEmail &&
    (existingEmails.has(corpEmail.toLowerCase()) || corpEmail.toLowerCase() === dupEmail)
  )
    errors.email = cancelledEmails.has(corpEmail.toLowerCase())
      ? t("newHire.errors.duplicateEmailCancelled")
      : t("newHire.errors.duplicateEmail");
  if (form.leadName && !form.lead) errors.lead = t("newHire.errors.leadNotFound");
  if (form.modality && !fromLabel.modality(form.modality))
    errors.modality = t("newHire.errors.pickFromList");
  if (form.contractType && !fromLabel.contractType(form.contractType))
    errors.contractType = t("newHire.errors.pickFromList");
  if (form.workSchedule && !fromLabel.workSchedule(form.workSchedule))
    errors.workSchedule = t("newHire.errors.pickFromList");
  if (showSensitive && form.docNumber && form.docNumber === dupDoc)
    errors.docNumber = t("newHire.errors.duplicateDoc");
  if (form.personalEmail && !EMAIL_RE.test(form.personalEmail))
    errors.personalEmail = t("newHire.errors.invalidEmail");
  if (form.birthday && form.joined) {
    const age =
      (new Date(form.joined).getTime() - new Date(form.birthday).getTime()) /
      (365.25 * 24 * 3600 * 1000);
    if (age < 16) errors.birthday = t("newHire.errors.tooYoung");
  }
  if (form.birthday && form.birthday > today) errors.birthday = t("newHire.errors.futureBirthday");
  if (showSensitive && form.docNumber && !/^[A-Za-z0-9.-]{5,15}$/.test(form.docNumber))
    errors.docNumber = t("newHire.errors.invalidDocNumber");
  if (showSensitive && form.cuil && !cuilSchema.safeParse(form.cuil.trim()).success)
    errors.cuil = t("newHire.errors.invalidCuil");
  if (form.phone && !/^[\d\s-]{6,15}$/.test(form.phone))
    errors.phone = t("newHire.errors.invalidPhone");
  if (form.hasChildren && form.childrenCount && !(Number(form.childrenCount) >= 1))
    errors.childrenCount = t("newHire.errors.invalidChildrenCount");
  if (form.nativeLanguage && !fromLabel.language(form.nativeLanguage))
    errors.nativeLanguage = t("newHire.errors.pickFromList");
  if (canSensitive) {
    if (form.emergency.some((e) => (e.name || e.phone) && !(e.name.trim() && e.phone.trim())))
      errors.emergency = t("newHire.errors.emergencyIncomplete");
    else if (form.emergency.some((e) => e.name.trim() && !fromLabel.relation(e.relation)))
      errors.emergency = t("newHire.errors.emergencyRelation");
  }

  const shownValue = (k: string) => (k === "lead" ? form.leadName : form[k as keyof Form]);
  const err = (k: string) => (touched[k] || shownValue(k) ? errors[k] : undefined);

  // ---- required fields per step ----
  const step1Ok =
    !!(
      form.role &&
      form.dept &&
      (form.lead || !leadRequired) &&
      form.modality &&
      form.joined &&
      form.contractType &&
      form.workSchedule
    ) && !STEP1_ERRORS.some((k) => errors[k]);
  const step2Ok = form.selfComplete
    ? !!(form.firstName && form.lastName && form.personalEmail) && !errors.personalEmail
    : !!(
        form.firstName &&
        form.lastName &&
        (form.docNumber || !canSensitive) &&
        form.birthday &&
        form.nationality &&
        form.country &&
        (form.personalEmail || recruiting)
      ) &&
      !errors.docNumber &&
      !errors.birthday &&
      !errors.personalEmail &&
      !errors.cuil &&
      !errors.phone &&
      !errors.childrenCount &&
      !errors.nativeLanguage;
  const step3Ok = !errors.emergency;
  const canNext = step === 1 ? step1Ok : step === 2 ? step2Ok : step === 3 ? step3Ok : true;
  const missing: string[] =
    step === 1
      ? (
          [
            [t("newHire.fields.role"), form.role],
            [t("newHire.fields.dept"), form.dept],
            [t("newHire.fields.lead"), form.lead || !leadRequired],
            [t("newHire.fields.modality"), form.modality],
            [t("newHire.fields.joined"), form.joined],
            [t("newHire.fields.contractType"), form.contractType],
            [t("newHire.fields.workSchedule"), form.workSchedule],
          ] as const
        )
          .filter(([, v]) => !v)
          .map(([k]) => k)
      : step === 2
        ? (
            [
              [t("newHire.fields.firstName"), form.firstName],
              [t("newHire.fields.lastName"), form.lastName],
              [t("newHire.fields.personalEmail"), form.personalEmail || recruiting],
              ...(form.selfComplete
                ? []
                : ([
                    [t("newHire.fields.docNumber"), form.docNumber || !canSensitive],
                    [t("newHire.fields.birthday"), form.birthday],
                    [t("newHire.fields.nationality"), form.nationality],
                    [t("newHire.fields.country"), form.country],
                  ] as const)),
            ] as const
          )
            .filter(([, v]) => !v)
            .map(([k]) => k)
        : [];
  const invalid = Object.keys(errors).filter((k) =>
    step === 1
      ? STEP1_ERRORS.includes(k)
      : step === 2
        ? !STEP1_ERRORS.includes(k) && k !== "emergency"
        : step === 3
          ? k === "emergency"
          : false,
  );

  const hasData =
    JSON.stringify(form) !== JSON.stringify(recruiting ? initialForm() : emptyForm(today));

  const reset = () => {
    setStep(1);
    setForm(initialForm());
    setMailPreboarding(true);
    setTouched({});
    setDupEmail("");
    setDupDoc("");
    setRecruitingError(undefined);
  };

  const requestClose = (v: boolean) => {
    if (busy) return;
    if (!v && hasData) {
      setDiscardOpen(true);
      return;
    }
    if (!v) reset();
    onOpenChange(v);
  };

  const fullName = () => `${form.firstName} ${form.lastName}`.trim();

  /** Draft payload: the form minus file blobs (and minus sensitive keys without access). */
  const toDraftPayload = (): DraftPayload => {
    const { docs, docType, docNumber, cuil, emergency, ...rest } = form;
    return {
      ...rest,
      secondaryLanguages: [...rest.secondaryLanguages],
      docs: docs.map(({ name, category }) => ({ name, category })),
      ...(canSensitive
        ? { docType, docNumber, cuil, emergency: emergency.map((e) => ({ ...e })) }
        : {}),
    };
  };

  const emergencyContacts = () =>
    form.emergency
      .filter((e) => e.name.trim())
      .map((e) => ({
        name: e.name.trim(),
        relation: fromLabel.relation(e.relation) ?? "other",
        phone: e.phone.trim(),
      }));

  /** Maps the form (Spanish UI vocabulary) to the server input (design 2.2 HireInput). */
  const toHireInput = (): HireInput => {
    const opt = (v: string) => v.trim() || undefined;
    const gender = form.gender ? fromLabel.wizardGender(form.gender) : undefined;
    const sendSensitive = showSensitive && !!form.docNumber;
    return {
      draftId: draft?.id,
      employee: {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        workEmail: corpEmail || undefined,
        position: form.role.trim(),
        departmentName: form.dept.trim(),
        country: opt(form.country),
        managerId: form.lead || undefined,
        modality: fromLabel.modality(form.modality) ?? "remote",
        contractType: fromLabel.contractType(form.contractType) ?? "other",
        workSchedule: fromLabel.workSchedule(form.workSchedule) ?? "full_time",
        gender,
        genderOther: gender === "other" ? opt(form.genderOther) : undefined,
        birthDate: opt(form.birthday),
        hireDate: form.joined || today,
      },
      personal: {
        personalEmail: opt(form.personalEmail),
        phone: form.phone.trim() ? `${form.phoneCode} ${form.phone.trim()}` : undefined,
        nationality: opt(form.nationality),
        residenceCountry: opt(form.country),
        hasChildren: form.hasChildren,
        childrenCount:
          form.hasChildren && Number(form.childrenCount) >= 1
            ? Math.trunc(Number(form.childrenCount))
            : undefined,
        nativeLanguage: fromLabel.language(form.nativeLanguage),
        secondaryLanguages: form.secondaryLanguages
          .map((l) => fromLabel.language(l))
          .filter((l): l is NonNullable<typeof l> => !!l),
        hasUniversity: form.hasUniversity,
        career: form.hasUniversity ? opt(form.career) : undefined,
      },
      sensitive: sendSensitive
        ? {
            documentType: fromLabel.documentType(form.docType) ?? "other",
            documentNumber: form.docNumber.trim(),
            cuil: opt(form.cuil),
            emergencyContacts: emergencyContacts(),
          }
        : undefined,
      startOnboarding: form.startOnboarding && (!recruiting || recruiting.canStartOnboarding),
    };
  };

  const errorCode = (error: unknown) =>
    error instanceof PeopleActionError ? error.code : peopleErrorCode(error);

  const saveDraft = async () => {
    if (busy || recruiting) return;
    setBusy(true);
    try {
      await actions.saveDraft(toDraftPayload(), draft?.id);
    } catch (error) {
      toast.error(t(`people.errors.${errorCode(error)}`));
      setBusy(false);
      return;
    }
    toast.info(t("newHire.toasts.draftSavedNoNumber"), {
      description: t("newHire.toasts.draftSavedHint"),
    });
    setBusy(false);
    reset();
    onOpenChange(false);
  };

  /** Hires the person; resolves true only when the server created them. */
  const confirm = async (): Promise<boolean> => {
    if (busy) return false;
    if (!step1Ok || !step2Ok || !step3Ok) {
      setTouched((t) => ({
        ...t,
        email: true,
        lead: true,
        modality: true,
        contractType: true,
        workSchedule: true,
        docNumber: true,
        birthday: true,
        personalEmail: true,
        cuil: true,
        phone: true,
        childrenCount: true,
        nativeLanguage: true,
      }));
      setStep(!step1Ok ? 1 : !step2Ok ? 2 : 3);
      toast.error(t("newHire.toasts.reviewRequired"));
      return false;
    }
    const input = toHireInput();
    setRecruitingError(undefined);
    setBusy(true);
    let hired: { id: string; fileNumber: string };
    try {
      hired = await (recruiting ? recruiting.confirm(input) : actions.hire(input));
    } catch (error) {
      setBusy(false);
      const code = errorCode(error);
      if (code === "duplicate_email") {
        setDupEmail(corpEmail.toLowerCase());
        setTouched((t) => ({ ...t, email: true }));
        setStep(1);
        toast.error(t("newHire.errors.duplicateEmail"));
      } else if (code === "duplicate_document") {
        setDupDoc(form.docNumber);
        setTouched((t) => ({ ...t, docNumber: true }));
        setStep(2);
        toast.error(t("newHire.errors.duplicateDoc"));
      } else if (recruiting) {
        setRecruitingError(recruiting.describeError(error));
      } else {
        toast.error(t(`people.errors.${code}`));
      }
      return false;
    }
    if (recruiting) {
      setBusy(false);
      reset();
      onOpenChange(false);
      return true;
    }
    const name = fullName();
    // Self-complete hires have no document yet, so emergency contacts go in a second call.
    const contacts = emergencyContacts();
    if (canSensitive && !input.sensitive && contacts.length) {
      await actions
        .updateSensitive(hired.id, { emergencyContacts: contacts })
        .catch(() => toast.error(t("newHire.toasts.emergencyFailed")));
    }
    if (form.selfComplete) {
      try {
        const { url, mail } = await actions.preboardingLink(
          { id: hired.id },
          { collectSensitive: canSensitive, send: mailPreboarding },
        );
        if (mail === "queued") {
          toast.info(t("newHire.toasts.preboardingMailed", { email: form.personalEmail }));
        } else {
          navigator.clipboard?.writeText(url).catch(() => {});
          toast.info(
            t(
              mailPreboarding
                ? "newHire.toasts.preboardingMailFailed"
                : "newHire.toasts.preboardingCopied",
            ),
            { description: url },
          );
        }
      } catch {
        toast.error(t("newHire.toasts.preboardingFailed"));
      }
    }
    // Files go to the new employee's record one by one (design 5.6). A failure never undoes
    // the hire: one toast with the count, the files can be uploaded later from Records.
    // Docs restored from a draft have no file (drafts keep only name and category): skipped.
    let failedUploads = 0;
    for (const d of form.docs) {
      if (!d.file) continue;
      try {
        await fileActions.uploadEmployeeFile({
          employeeId: hired.id,
          name: d.name.trim() || d.file.name,
          category: slugFromCategory(d.category) ?? "other",
          file: d.file,
        });
      } catch {
        failedUploads += 1;
      }
    }
    if (failedUploads > 0) {
      toast.error(t("newHire.toasts.uploadsFailed", { count: failedUploads }));
    }
    toast.success(t("newHire.toasts.hireCreated", { name, fileNumber: hired.fileNumber }), {
      action: {
        label: t("newHire.toasts.viewRecord"),
        onClick: () =>
          navigate({ to: "/dashboard/people/$employeeId", params: { employeeId: hired.id } }),
      },
    });
    setBusy(false);
    reset();
    onOpenChange(false);
    return true;
  };

  const reviewBlocks: { title: string; step: number; rows: [string, string][] }[] = [
    {
      title: t("newHire.steps.jobInfo"),
      step: 1,
      rows: [
        [t("newHire.fields.fileNumber"), fileNumber],
        [t("newHire.fields.role"), form.role],
        [t("newHire.fields.dept"), form.dept],
        [t("newHire.fields.lead"), form.leadName],
        [t("newHire.fields.modality"), form.modality],
        [t("newHire.fields.joined"), form.joined],
        [t("newHire.fields.contractType"), form.contractType],
        [t("newHire.fields.workSchedule"), form.workSchedule],
        [t("newHire.fields.corpEmail"), corpEmail],
      ],
    },
    {
      title: t("newHire.steps.personalInfo"),
      step: 2,
      rows: [
        [t("newHire.fields.firstName"), form.firstName],
        [t("newHire.fields.lastName"), form.lastName],
        [
          t("newHire.fields.document"),
          showSensitive
            ? `${DOC_TYPE_LABELS[form.docType] ? t(DOC_TYPE_LABELS[form.docType]) : form.docType} ${form.docNumber}`
            : "",
        ],
        [t("newHire.fields.cuil"), showSensitive ? form.cuil : ""],
        [t("newHire.fields.birthday"), form.birthday],
        [t("newHire.fields.nationality"), form.nationality],
        [t("newHire.fields.country"), form.country],
        [
          t("newHire.fields.gender"),
          form.gender === "Otro"
            ? form.genderOther
            : GENDER_LABELS[form.gender]
              ? t(GENDER_LABELS[form.gender])
              : form.gender,
        ],
        [t("newHire.fields.phone"), form.phone ? `${form.phoneCode} ${form.phone}` : ""],
        [t("newHire.fields.personalEmail"), form.personalEmail],
        [
          t("newHire.fields.children"),
          form.hasChildren
            ? t("newHire.review.childrenYes", { count: form.childrenCount || "—" })
            : t("newHire.review.no"),
        ],
        [
          t("newHire.fields.languages"),
          [form.nativeLanguage, ...form.secondaryLanguages].filter(Boolean).join(", "),
        ],
        [
          t("newHire.fields.university"),
          form.hasUniversity
            ? t("newHire.review.universityYes", { career: form.career })
            : t("newHire.review.no"),
        ],
        ...(form.selfComplete
          ? [
              [t("newHire.fields.selfComplete"), t("newHire.review.selfCompleteYes")] as [
                string,
                string,
              ],
            ]
          : []),
      ],
    },
    {
      title: t("newHire.steps.emergencyContact"),
      step: 3,
      rows: !canSensitive
        ? [[t("newHire.review.noContacts"), "—"]]
        : form.emergency.length
          ? form.emergency.flatMap((e, i) => [
              [
                t("newHire.review.contactN", { n: i + 1 }),
                `${e.name} · ${e.relation} · ${e.phone}`,
              ] as [string, string],
            ])
          : [[t("newHire.review.noContacts"), "—"]],
    },
    {
      title: t("newHire.steps.documents"),
      step: 4,
      rows: form.docs.length
        ? form.docs.map((d) => [d.name, d.category] as [string, string])
        : [[t("newHire.review.noFiles"), "—"]],
    },
  ];

  return (
    <>
      <Dialog open={open} onOpenChange={requestClose}>
        <DialogContent
          className="max-h-[92vh] max-w-2xl overflow-y-auto"
          // From a candidate the role comes prefilled: focusing it would select and hide the title.
          onOpenAutoFocus={recruiting ? (event) => event.preventDefault() : undefined}
        >
          <DialogHeader>
            <DialogTitle className={recruiting ? "tracking-tight" : "uppercase tracking-tight"}>
              {t("newHire.wizard.title")}
            </DialogTitle>
            <DialogDescription>
              {t("newHire.wizard.description", {
                step: recruiting && step === 5 ? 4 : step,
                total: recruiting ? 4 : 5,
                stepName: t(STEPS[step - 1]),
                fileNumber,
              })}
            </DialogDescription>
          </DialogHeader>

          {/* progress bar */}
          <div className="flex gap-1.5">
            {STEPS.map((s, i) =>
              recruiting && i === 3 ? null : (
                <div key={s} className="flex-1">
                  <div className={cn("h-1.5 rounded-full", i < step ? "bg-primary" : "bg-muted")} />
                  <p
                    className={cn(
                      "mt-1 text-[10px] leading-tight",
                      i + 1 === step ? "font-semibold text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {t(s)}
                  </p>
                </div>
              ),
            )}
          </div>
          {step <= 2 && <RequiredLegend />}

          {step === 1 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("newHire.fields.fileNumber")}>
                <Input value={fileNumber} disabled className="bg-muted/50" />
              </Field>
              <Field
                label={t("newHire.fields.role")}
                required
                className={recruiting ? "sm:col-span-2" : undefined}
              >
                <Combo
                  id="nh-role"
                  value={form.role}
                  onChange={(v) => set("role", v)}
                  options={roles}
                  placeholder={t("newHire.placeholders.role")}
                />
              </Field>
              <Field label={t("newHire.fields.dept")} required>
                <Combo
                  id="nh-dept"
                  value={form.dept}
                  onChange={(v) => set("dept", v)}
                  options={areas}
                  placeholder={t("newHire.placeholders.dept")}
                />
              </Field>
              <Field label={t("newHire.fields.lead")} required={leadRequired} error={err("lead")}>
                <Combo
                  id="nh-lead"
                  value={form.leadName}
                  onChange={setLead}
                  onBlur={() => touch("lead")}
                  options={
                    form.dept
                      ? [
                          ...leadOptions.filter((o) => o.dept === form.dept),
                          ...leadOptions.filter((o) => o.dept !== form.dept),
                        ].map((o) => o.label)
                      : leadOptions.map((o) => o.label)
                  }
                  placeholder={t("newHire.placeholders.lead")}
                />
              </Field>
              <Field label={t("newHire.fields.modality")} required error={err("modality")}>
                <Combo
                  id="nh-modality"
                  value={form.modality}
                  onChange={(v) => set("modality", v)}
                  onBlur={() => touch("modality")}
                  options={MODALITIES}
                  placeholder={t("newHire.placeholders.modality")}
                />
              </Field>
              <Field label={t("newHire.fields.joined")} required>
                <Input
                  type="date"
                  value={form.joined}
                  onChange={(e) => set("joined", e.target.value)}
                />
              </Field>
              <Field label={t("newHire.fields.contractType")} required error={err("contractType")}>
                <Combo
                  id="nh-contract"
                  value={form.contractType}
                  onChange={(v) => set("contractType", v)}
                  onBlur={() => touch("contractType")}
                  options={CONTRACT_TYPES}
                  placeholder={t("newHire.placeholders.contractType")}
                />
              </Field>
              <Field label={t("newHire.fields.workSchedule")} error={err("workSchedule")}>
                <Combo
                  id="nh-work-schedule"
                  value={form.workSchedule}
                  onChange={(v) => set("workSchedule", v)}
                  onBlur={() => touch("workSchedule")}
                  options={WORK_SCHEDULES}
                  placeholder={t("newHire.placeholders.workSchedule")}
                />
              </Field>
              <Field label={t("newHire.fields.corpEmail")} error={err("email")}>
                <Input
                  value={form.email}
                  onChange={(e) => set("email", e.target.value)}
                  onBlur={() => touch("email")}
                  placeholder={t("newHire.placeholders.corpEmailOptional")}
                />
                {!form.email.trim() && (
                  <p className="text-[11px] text-muted-foreground">
                    {t("newHire.wizard.noWorkEmail")}
                  </p>
                )}
              </Field>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              {!recruiting && (
                <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 px-4 py-3">
                  <span className="text-sm font-medium">
                    {t("newHire.wizard.selfCompleteToggle")}
                  </span>
                  <Switch
                    checked={form.selfComplete}
                    onCheckedChange={(v) => set("selfComplete", v)}
                  />
                </label>
              )}
              {form.selfComplete && (
                <p className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
                  {t("newHire.wizard.selfCompleteHint")}
                </p>
              )}
              {form.selfComplete && (
                <label className="flex items-start justify-between gap-3 rounded-xl border border-border px-4 py-3">
                  <span className="space-y-0.5">
                    <span className="block text-sm font-medium">
                      {t("newHire.wizard.sendPreboardingMail", {
                        email: form.personalEmail || "—",
                      })}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {t("newHire.wizard.sendPreboardingMailHint")}
                    </span>
                  </span>
                  <Switch checked={mailPreboarding} onCheckedChange={setMailPreboarding} />
                </label>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("newHire.fields.firstName")} required>
                  <Input
                    value={form.firstName}
                    onChange={(e) => set("firstName", e.target.value)}
                  />
                </Field>
                <Field label={t("newHire.fields.lastName")} required>
                  <Input value={form.lastName} onChange={(e) => set("lastName", e.target.value)} />
                </Field>
                <Field
                  label={t("newHire.fields.personalEmail")}
                  required={!recruiting}
                  error={err("personalEmail")}
                >
                  <Input
                    value={form.personalEmail}
                    onChange={(e) => set("personalEmail", e.target.value)}
                    onBlur={() => touch("personalEmail")}
                    placeholder={t("newHire.placeholders.personalEmail")}
                  />
                </Field>
                {!form.selfComplete && (
                  <>
                    {showSensitive && (
                      <>
                        <Field label={t("newHire.fields.docType")} required>
                          <Select value={form.docType} onValueChange={(v) => set("docType", v)}>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {DOC_TYPES.map((d) => (
                                <SelectItem key={d} value={d}>
                                  {t(DOC_TYPE_LABELS[d])}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field
                          label={t("newHire.fields.docNumber")}
                          required
                          error={err("docNumber")}
                        >
                          <Input
                            value={form.docNumber}
                            onChange={(e) => set("docNumber", e.target.value)}
                            onBlur={() => touch("docNumber")}
                          />
                        </Field>
                        <Field label={t("newHire.fields.cuilTaxId")} error={err("cuil")}>
                          <Input
                            value={form.cuil}
                            onChange={(e) => set("cuil", e.target.value)}
                            onBlur={() => touch("cuil")}
                          />
                        </Field>
                      </>
                    )}
                    <Field label={t("newHire.fields.birthday")} required error={err("birthday")}>
                      <Input
                        type="date"
                        max={today}
                        value={form.birthday}
                        onChange={(e) => set("birthday", e.target.value)}
                        onBlur={() => touch("birthday")}
                      />
                    </Field>
                    <Field label={t("newHire.fields.nationality")} required>
                      <Combo
                        id="nh-nationality"
                        value={form.nationality}
                        onChange={(v) => set("nationality", v)}
                        options={COUNTRIES}
                        placeholder={t("newHire.placeholders.country")}
                      />
                    </Field>
                    <Field label={t("newHire.fields.country")} required>
                      <Combo
                        id="nh-country"
                        value={form.country}
                        onChange={(v) => set("country", v)}
                        options={COUNTRIES}
                        placeholder={t("newHire.placeholders.country")}
                      />
                    </Field>
                    <Field label={t("newHire.fields.gender")}>
                      <Select value={form.gender} onValueChange={(v) => set("gender", v)}>
                        <SelectTrigger>
                          <SelectValue placeholder={t("newHire.placeholders.optional")} />
                        </SelectTrigger>
                        <SelectContent>
                          {GENDERS.map((g) => (
                            <SelectItem key={g} value={g}>
                              {t(GENDER_LABELS[g])}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                    {form.gender === "Otro" && (
                      <Field label={t("newHire.fields.genderOther")}>
                        <Input
                          value={form.genderOther}
                          onChange={(e) => set("genderOther", e.target.value)}
                        />
                      </Field>
                    )}
                    <Field label={t("newHire.fields.phone")} error={err("phone")}>
                      <div className="flex gap-2">
                        <div className="w-[96px] shrink-0">
                          <Combo
                            id="nh-phonecode"
                            value={form.phoneCode}
                            onChange={(v) => set("phoneCode", v)}
                            options={PHONE_CODES}
                            placeholder="+54"
                          />
                        </div>
                        <Input
                          value={form.phone}
                          onChange={(e) => set("phone", e.target.value)}
                          onBlur={() => touch("phone")}
                          placeholder="9 11 5555-5555"
                        />
                      </div>
                    </Field>
                    <Field label={t("newHire.fields.hasChildren")} error={err("childrenCount")}>
                      <div className="flex items-center gap-3 pt-2">
                        <Switch
                          checked={form.hasChildren}
                          onCheckedChange={(v) => set("hasChildren", v)}
                        />
                        <span className="text-sm">
                          {form.hasChildren ? t("newHire.review.yes") : t("newHire.review.no")}
                        </span>
                        {form.hasChildren && (
                          <Input
                            className="w-24"
                            type="number"
                            min={1}
                            value={form.childrenCount}
                            onChange={(e) => set("childrenCount", e.target.value)}
                            onBlur={() => touch("childrenCount")}
                            placeholder={t("newHire.placeholders.childrenCount")}
                          />
                        )}
                      </div>
                    </Field>
                    <Field label={t("newHire.fields.nativeLanguage")} error={err("nativeLanguage")}>
                      <Combo
                        id="nh-language"
                        value={form.nativeLanguage}
                        onChange={(v) => set("nativeLanguage", v)}
                        onBlur={() => touch("nativeLanguage")}
                        options={LANGUAGES}
                        placeholder={t("newHire.placeholders.language")}
                      />
                    </Field>
                    <Field label={t("newHire.fields.secondaryLanguages")}>
                      <div className="flex flex-wrap gap-1.5 rounded-md border border-border p-2">
                        {LANGUAGES.filter((i) => i !== form.nativeLanguage).map((i) => {
                          const on = form.secondaryLanguages.includes(i);
                          return (
                            <button
                              key={i}
                              type="button"
                              onClick={() =>
                                set(
                                  "secondaryLanguages",
                                  on
                                    ? form.secondaryLanguages.filter((x) => x !== i)
                                    : [...form.secondaryLanguages, i],
                                )
                              }
                              className={cn(
                                "rounded-full border px-2.5 py-1 text-xs transition-colors",
                                on
                                  ? "border-primary bg-primary/10 text-primary"
                                  : "border-border text-muted-foreground hover:text-foreground",
                              )}
                            >
                              {i}
                            </button>
                          );
                        })}
                      </div>
                    </Field>
                    <Field label={t("newHire.fields.university")}>
                      <div className="flex items-center gap-3 pt-2">
                        <Switch
                          checked={form.hasUniversity}
                          onCheckedChange={(v) => set("hasUniversity", v)}
                        />
                        <span className="text-sm">
                          {form.hasUniversity ? t("newHire.review.yes") : t("newHire.review.no")}
                        </span>
                      </div>
                    </Field>
                    {form.hasUniversity && (
                      <Field label={t("newHire.fields.degree")}>
                        <Input
                          value={form.career}
                          onChange={(e) => set("career", e.target.value)}
                          placeholder={t("newHire.placeholders.degree")}
                        />
                      </Field>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {step === 3 && !canSensitive && (
            <p className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
              {t("newHire.wizard.emergencyRestricted")}
            </p>
          )}

          {step === 3 && canSensitive && (
            <div className="space-y-4">
              <p className="text-xs text-muted-foreground">{t("newHire.wizard.emergencyHint")}</p>
              {form.emergency.map((c, i) => (
                <div
                  key={i}
                  className="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-3"
                >
                  <Field label={t("newHire.fields.firstName")}>
                    <Input
                      value={c.name}
                      onChange={(e) =>
                        set(
                          "emergency",
                          form.emergency.map((x, j) =>
                            j === i ? { ...x, name: e.target.value } : x,
                          ),
                        )
                      }
                    />
                  </Field>
                  <Field label={t("newHire.fields.relation")}>
                    <Combo
                      id={`nh-relation-${i}`}
                      value={c.relation}
                      onChange={(v) =>
                        set(
                          "emergency",
                          form.emergency.map((x, j) => (j === i ? { ...x, relation: v } : x)),
                        )
                      }
                      options={RELATIONSHIPS}
                      placeholder={t("newHire.placeholders.relation")}
                    />
                  </Field>
                  <div className="flex items-end gap-2">
                    <Field label={t("newHire.fields.phone")}>
                      <Input
                        value={c.phone}
                        onChange={(e) =>
                          set(
                            "emergency",
                            form.emergency.map((x, j) =>
                              j === i ? { ...x, phone: e.target.value } : x,
                            ),
                          )
                        }
                      />
                    </Field>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="mb-0.5"
                      onClick={() =>
                        set(
                          "emergency",
                          form.emergency.filter((_, j) => j !== i),
                        )
                      }
                      aria-label={t("newHire.wizard.removeContact")}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() =>
                  set("emergency", [...form.emergency, { name: "", relation: "", phone: "" }])
                }
              >
                <Plus className="h-3.5 w-3.5" /> {t("newHire.wizard.addContact")}
              </Button>
              {errors.emergency && <p className="text-xs text-rose-600">{errors.emergency}</p>}
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border p-8 text-center hover:bg-muted/40">
                <UploadCloud className="h-6 w-6 text-primary" />
                <span className="text-sm font-medium">{t("newHire.wizard.dropFiles")}</span>
                <span className="text-xs text-muted-foreground">
                  {t("newHire.wizard.dropFilesHint")}
                </span>
                <span className="text-xs text-muted-foreground">
                  {t("files.hints.recordTypes")} · {t("files.hints.maxSize")}
                </span>
                <input
                  type="file"
                  multiple
                  accept={acceptAttr(RECORD_FILE_TYPES)}
                  className="hidden"
                  onChange={(e) => {
                    // UX precheck only (extension and size); the server checks the content.
                    const rejected = new Set<FileErrorCode>();
                    const files = Array.from(e.target.files ?? []).filter((f) => {
                      const code = precheckFile(f, RECORD_FILE_TYPES);
                      if (code) rejected.add(code);
                      return !code;
                    });
                    for (const code of rejected) toast.error(t(`files.errors.${code}`));
                    if (files.length)
                      set("docs", [
                        ...form.docs,
                        ...files.map((f) => ({
                          name: f.name,
                          category: DOC_CATEGORIES[0] as string,
                          file: f,
                        })),
                      ]);
                    e.target.value = "";
                  }}
                />
              </label>
              {form.docs.map((d, i) => (
                <div
                  key={i}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2.5"
                >
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{d.name}</span>
                  <Select
                    value={d.category}
                    onValueChange={(v) =>
                      set(
                        "docs",
                        form.docs.map((x, j) => (j === i ? { ...x, category: v } : x)),
                      )
                    }
                  >
                    <SelectTrigger className="w-[220px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DOC_CATEGORIES.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() =>
                      set(
                        "docs",
                        form.docs.filter((_, j) => j !== i),
                      )
                    }
                    aria-label={t("newHire.wizard.removeFile")}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              {reviewBlocks
                .filter((block) => !recruiting || block.step !== 4)
                .map((b) => (
                  <div key={b.title} className="rounded-xl border border-border p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <p className="text-sm font-bold uppercase tracking-wider">{b.title}</p>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="gap-1.5"
                        onClick={() => setStep(b.step)}
                      >
                        <Pencil className="h-3.5 w-3.5" /> {t("newHire.review.edit")}
                      </Button>
                    </div>
                    <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
                      {b.rows
                        .filter(([, v]) => v)
                        .map(([k, v]) => (
                          <div key={k} className="flex justify-between gap-3 text-sm">
                            <dt className="text-muted-foreground">{k}</dt>
                            <dd className="text-right font-medium">{v}</dd>
                          </div>
                        ))}
                    </dl>
                  </div>
                ))}
              {(!recruiting || recruiting.canStartOnboarding) && (
                <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 px-4 py-3">
                  <span className="text-sm font-medium">{t("newHire.review.startOnboarding")}</span>
                  <Switch
                    checked={form.startOnboarding}
                    onCheckedChange={(v) => set("startOnboarding", v)}
                  />
                </label>
              )}
            </div>
          )}

          {recruitingError && (
            <p role="alert" className="text-sm text-destructive">
              {recruitingError}
            </p>
          )}
          <DialogFooter className="gap-2 sm:justify-between">
            <div className="flex gap-2">
              <Button
                variant="ghost"
                onClick={() =>
                  step === 1
                    ? requestClose(false)
                    : setStep(recruiting && step === 5 ? 3 : step - 1)
                }
              >
                {step === 1 ? t("newHire.wizard.cancel") : t("newHire.wizard.back")}
              </Button>
              {!recruiting && (
                <Button
                  variant="outline"
                  disabled={busy || !canEdit}
                  onClick={() => void saveDraft()}
                >
                  {t("newHire.wizard.saveDraft")}
                </Button>
              )}
            </div>
            {step < 5 ? (
              <div className="flex flex-col items-end gap-1">
                <Button
                  disabled={!canNext}
                  onClick={() => setStep(recruiting && step === 3 ? 5 : step + 1)}
                >
                  {t("newHire.wizard.next")}
                </Button>
                {!canNext && (
                  <p className="max-w-xs text-right text-[11px] text-muted-foreground">
                    {missing.length
                      ? t("newHire.wizard.missing", {
                          fields: missing.join(", "),
                        })
                      : invalid.length
                        ? t("newHire.wizard.checkRed")
                        : ""}
                  </p>
                )}
              </div>
            ) : (
              <div className="flex gap-2">
                {!recruiting && form.startOnboarding && (
                  <Button
                    variant="outline"
                    disabled={busy || !canEdit}
                    onClick={async () => {
                      if (await confirm()) void navigate({ to: "/dashboard/onboarding" });
                    }}
                  >
                    {t("newHire.wizard.goToOnboarding")}
                  </Button>
                )}
                <Button
                  className="bg-emerald-600 text-white hover:bg-emerald-700"
                  disabled={busy || !canEdit}
                  onClick={() => void confirm()}
                >
                  {busy ? t("newHire.wizard.saving") : t("newHire.wizard.confirm")}
                </Button>
              </div>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Custom confirmation when closing with data entered */}
      <Dialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="uppercase tracking-tight">
              {t("newHire.discard.title")}
            </DialogTitle>
            <DialogDescription>{t("newHire.discard.description")}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setDiscardOpen(false)}>
              {t("newHire.discard.back")}
            </Button>
            {!recruiting && (
              <Button
                variant="outline"
                disabled={busy || !canEdit}
                onClick={() => {
                  setDiscardOpen(false);
                  void saveDraft();
                }}
              >
                {t("newHire.wizard.saveDraft")}
              </Button>
            )}
            <Button
              className="bg-rose-600 text-white hover:bg-rose-700"
              onClick={() => {
                setDiscardOpen(false);
                reset();
                onOpenChange(false);
              }}
            >
              {t("newHire.discard.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Rebuilds the form from a saved draft; unknown or missing keys fall back to the empty form. */
function formFromDraft(d: Draft): Form {
  const base = emptyForm(typeof d.joined === "string" && d.joined ? d.joined : "");
  const str = (v: unknown, fallback: string) => (typeof v === "string" ? v : fallback);
  const bool = (v: unknown) => v === true;
  const list = <T,>(v: unknown, keep: (x: unknown) => x is T): T[] =>
    Array.isArray(v) ? v.filter(keep) : [];
  const isObj = (x: unknown): x is Record<string, unknown> =>
    !!x && typeof x === "object" && !Array.isArray(x);
  const out: Form = { ...base };
  for (const k of Object.keys(base) as (keyof Form)[]) {
    const v = (d as Record<string, unknown>)[k];
    if (typeof base[k] === "string") (out as Record<string, unknown>)[k] = str(v, base[k]);
    else if (typeof base[k] === "boolean") (out as Record<string, unknown>)[k] = bool(v);
  }
  out.secondaryLanguages = list(
    d.secondaryLanguages,
    (x): x is string => typeof x === "string" && LANGUAGES.includes(x),
  );
  out.emergency = list(d.emergency, isObj).map((e) => ({
    name: str(e.name, ""),
    relation: str(e.relation, ""),
    phone: str(e.phone, ""),
  }));
  out.docs = list(d.docs, isObj).map((x) => ({
    name: str(x.name, ""),
    category: str(x.category, DOC_CATEGORIES[0]),
  }));
  return out;
}

export function DraftBadge() {
  const { t } = useT();
  return (
    <Badge className="bg-amber-100 text-amber-800 text-[10px]">{t("newHire.drafts.badge")}</Badge>
  );
}

/** New hires saved as drafts, to resume or discard them (Payroll and Records). */
export function PendingDrafts() {
  // Drafts are only readable by payroll/records editors: do not even query them otherwise.
  const { canEdit } = wizardAccess(useModuleAccess());
  return canEdit ? <PendingDraftsList /> : null;
}

function PendingDraftsList() {
  const { t } = useT();
  const actions = usePeopleActions();
  // The list only carries name and role (B22 security fixes); "Continue" loads the whole draft.
  const { drafts } = useEmployeeDrafts<DraftSummary>();
  const [editing, setEditing] = useState<Draft | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [removing, setRemoving] = useState<DraftSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const draftName = (d: DraftSummary) =>
    `${d.firstName ?? ""} ${d.lastName ?? ""}`.trim() || t("newHire.drafts.noName");
  if (!drafts.length && !editing) return null;
  return (
    <>
      {drafts.length > 0 && (
        <div className="rounded-xl border border-amber-300/60 bg-amber-50/60 p-4 dark:border-amber-500/30 dark:bg-amber-500/5">
          <p className="text-sm font-semibold">
            {t("newHire.drafts.title", { count: drafts.length })}
          </p>
          <ul className="mt-2 space-y-2">
            {drafts.map((d) => (
              <li
                key={d.id}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-2.5"
              >
                <DraftBadge />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {draftName(d)}{" "}
                  <span className="font-normal text-muted-foreground">
                    · {d.role || t("newHire.drafts.noRole")}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  disabled={loadingId !== null}
                  onClick={async () => {
                    // Wait for the whole draft: saving from the summary would drop its sensitive keys.
                    setLoadingId(d.id);
                    try {
                      const full = await actions.loadDraft(d.id);
                      setEditing({
                        ...full.payload,
                        id: full.id,
                        updatedAt: full.updatedAt,
                      } as Draft);
                    } catch (error) {
                      const code =
                        error instanceof PeopleActionError ? error.code : peopleErrorCode(error);
                      toast.error(t(`people.errors.${code}`));
                    } finally {
                      setLoadingId(null);
                    }
                  }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  {t("newHire.drafts.continue")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t("newHire.drafts.deleteAria", { name: draftName(d) })}
                  onClick={() => setRemoving(d)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {editing && (
        <NewHireWizard
          key={editing.id}
          open
          draft={editing}
          onOpenChange={(v) => {
            if (!v) setEditing(null);
          }}
        />
      )}
      <Dialog open={!!removing} onOpenChange={(v) => !v && !deleting && setRemoving(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("newHire.drafts.deleteTitle")}</DialogTitle>
            <DialogDescription>
              {t("newHire.drafts.deleteDescriptionNoNumber", {
                name: removing ? draftName(removing) : "",
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="ghost" disabled={deleting} onClick={() => setRemoving(null)}>
              {t("newHire.drafts.back")}
            </Button>
            <Button
              className="bg-rose-600 text-white hover:bg-rose-700"
              disabled={deleting}
              onClick={async () => {
                if (!removing) return;
                setDeleting(true);
                try {
                  await actions.removeDraft(removing.id);
                  toast.success(t("newHire.toasts.draftDeleted"));
                  setRemoving(null);
                } catch (error) {
                  const code =
                    error instanceof PeopleActionError ? error.code : peopleErrorCode(error);
                  toast.error(t(`people.errors.${code}`));
                } finally {
                  setDeleting(false);
                }
              }}
            >
              {t("newHire.drafts.confirmDelete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
