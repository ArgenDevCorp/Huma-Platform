/**
 * Edit an existing employee: work, personal and sensitive sections, each shown editable only
 * when the caller has the access its RPC requires (see `editAccess`). Only changed fields are
 * sent; after saving, the people queries are refetched by `usePeopleActions`.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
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
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useT } from "@/lib/i18n";
import { PeopleActionError, usePeopleActions } from "@/lib/people/actions";
import {
  canEditHireDate,
  diffPersonal,
  diffSensitive,
  diffWork,
  effectiveDateField,
  validateEffectiveOn,
  editAccess,
  isEmptyPatch,
  maskSecret,
  SECRET_FIELDS,
  toEditForms,
  validatePersonal,
  validateSensitive,
  validateWork,
  type EditForms,
  type EditSection,
  type FieldErrors,
} from "@/lib/people/edit-form";
import {
  useEmployeeDetail,
  useModuleAccess,
  useOrgCatalog,
  useOrgToday,
  usePayrollModel,
} from "@/lib/people/hooks";
import {
  CONTRACT_TYPES,
  DOCUMENT_TYPES,
  GENDERS,
  LANGUAGE_CODES,
  WORK_MODALITIES,
  WORK_SCHEDULES,
  peopleErrorCode,
  type EmployeeDetail,
} from "@/lib/people/types";
import { cn } from "@/lib/utils";
import { RequiredLegend, RequiredMark } from "@/components/ui/required-mark";

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

function Field({
  label,
  error,
  hint,
  children,
  id,
  required,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
  id: string;
  required?: boolean;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        {label}
        {required && <RequiredMark />}
      </label>
      {children}
      {hint && !error && <p className="text-[11px] text-muted-foreground">{hint}</p>}
      {error && (
        <p role="alert" className="text-[11px] text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function EmployeeEditDialog({
  employeeId,
  open,
  onOpenChange,
}: {
  employeeId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const detail = useEmployeeDetail(open ? employeeId : null);
  // The header X closes through onOpenChange; route it to the body so unsaved edits ask first.
  const closeGuard = useRef<(() => void) | null>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && closeGuard.current) closeGuard.current();
        else onOpenChange(next);
      }}
    >
      {open && detail.data ? (
        <EditBody
          key={employeeId}
          detail={detail.data}
          onClose={() => onOpenChange(false)}
          closeGuard={closeGuard}
        />
      ) : open ? (
        <DialogContent className="max-w-2xl">
          <LoadingState error={detail.error} />
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

function LoadingState({ error }: { error: unknown }) {
  const { t } = useT();
  const code = error ? peopleErrorCode(error) : null;
  return (
    <DialogHeader>
      <DialogTitle>{t("employeeEdit.title")}</DialogTitle>
      <DialogDescription aria-busy={!code}>
        {code ? t(`people.errors.${code}`) : t("people.loading")}
      </DialogDescription>
    </DialogHeader>
  );
}

function EditBody({
  detail,
  onClose,
  closeGuard,
}: {
  detail: EmployeeDetail;
  onClose: () => void;
  closeGuard: React.MutableRefObject<(() => void) | null>;
}) {
  const { t } = useT();
  const uid = useId();
  const today = useOrgToday();
  const actions = usePeopleActions();
  const moduleAccess = useModuleAccess();
  const access = editAccess(moduleAccess, detail);
  // B22 decision 12: the personal tab (even read-only) needs records:view.
  const canSeePersonal = moduleAccess.records !== "none";
  const catalog = useOrgCatalog();
  const { active } = usePayrollModel();
  const initial = useMemo(() => toEditForms(detail), [detail]);
  const [forms, setForms] = useState<EditForms>(initial);
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [tab, setTab] = useState<EditSection>("work");
  const hireDateEditable = canEditHireDate(detail.employee.stage);
  const [effectiveOn, setEffectiveOn] = useState("");

  const workDiff = access.work ? diffWork(initial.work, forms.work, { hireDateEditable }) : {};
  // B19 decision 5: date the job change takes effect (only for job fields, past hires).
  const effectiveBounds = effectiveDateField(workDiff, detail.employee, today);
  const effectiveValue = effectiveOn || effectiveBounds?.max || "";
  const effectiveError = effectiveBounds
    ? validateEffectiveOn(effectiveValue, effectiveBounds)
    : undefined;
  const patches = {
    work:
      effectiveBounds && !isEmptyPatch(workDiff)
        ? { ...workDiff, effectiveOn: effectiveValue }
        : workDiff,
    personal: access.personal ? diffPersonal(initial.personal, forms.personal) : {},
    sensitive: access.sensitive ? diffSensitive(initial.sensitive, forms.sensitive) : {},
  };
  const dirty = Object.values(patches).some((p) => !isEmptyPatch(p));
  const errors: Record<EditSection, FieldErrors> = {
    work: access.work
      ? {
          ...validateWork(forms.work, today),
          ...(effectiveError ? { effectiveOn: effectiveError } : {}),
        }
      : {},
    personal: access.personal ? validatePersonal(forms.personal) : {},
    sensitive: access.sensitive ? validateSensitive(forms.sensitive) : {},
  };
  const hasErrors = Object.values(errors).some((e) => Object.keys(e).length > 0);

  const errorFor = (section: EditSection, field: string): string | undefined => {
    const server = serverErrors[field];
    if (server) return t(`people.errors.${server}`);
    const code = errors[section][field];
    return code && touched[field] ? t(`employeeEdit.errors.${code}`) : undefined;
  };

  function setField<S extends EditSection, K extends keyof EditForms[S]>(
    section: S,
    key: K,
    value: EditForms[S][K],
  ) {
    setForms((f) => ({ ...f, [section]: { ...f[section], [key]: value } }));
    setTouched((s) => ({ ...s, [key as string]: true }));
    setServerErrors((s) => ({ ...s, [key as string]: undefined }));
  }

  const requestClose = () => {
    if (saving) return;
    if (dirty) setConfirmDiscard(true);
    else onClose();
  };
  closeGuard.current = requestClose;
  useEffect(
    () => () => {
      closeGuard.current = null;
    },
    [closeGuard],
  );

  const save = async () => {
    if (!dirty || saving) return;
    if (hasErrors) {
      setTouched(
        Object.fromEntries(
          Object.values(errors).flatMap((e) => Object.keys(e).map((k) => [k, true])),
        ),
      );
      const first = (["work", "personal", "sensitive"] as const).find(
        (s) => Object.keys(errors[s]).length > 0,
      );
      if (first) setTab(first);
      toast.error(t("employeeEdit.toasts.fixErrors"));
      return;
    }
    setSaving(true);
    const id = detail.employee.id;
    let section: EditSection = "work";
    try {
      if (!isEmptyPatch(patches.work)) {
        section = "work";
        await actions.updateEmployee(id, patches.work);
      }
      if (!isEmptyPatch(patches.personal)) {
        section = "personal";
        await actions.updatePersonal(id, patches.personal);
      }
      if (!isEmptyPatch(patches.sensitive)) {
        section = "sensitive";
        await actions.updateSensitive(id, patches.sensitive);
      }
      toast.success(t("employeeEdit.toasts.saved", { name: detail.employee.fullName }));
      onClose();
    } catch (error) {
      const code = error instanceof PeopleActionError ? error.code : "failed";
      if (code === "duplicate_email") setServerErrors({ workEmail: code });
      else if (code === "duplicate_document") setServerErrors({ documentNumber: code });
      else if (code === "effective_before_last_change") setServerErrors({ effectiveOn: code });
      setTab(section);
      toast.error(
        code === "encryption_unavailable"
          ? t("people.errors.encryption_unavailable")
          : t("employeeEdit.toasts.failed", {
              section: t(`employeeEdit.sections.${section}`),
              reason: t(`people.errors.${code}`),
            }),
      );
    } finally {
      setSaving(false);
    }
  };

  const w = forms.work;
  const p = forms.personal;
  const s = forms.sensitive;
  const managers = active
    .filter((m) => m.id !== detail.employee.id)
    .sort((a, b) => a.name.localeCompare(b.name));
  const fid = (k: string) => `${uid}-${k}`;
  const readOnlyNote = (allowed: boolean) =>
    allowed ? null : (
      <p role="status" className="rounded-md bg-muted/40 p-2 text-xs text-muted-foreground">
        {t("employeeEdit.readOnly")}
      </p>
    );

  return (
    <>
      <DialogContent
        className="max-h-[90vh] max-w-2xl overflow-y-auto"
        onEscapeKeyDown={(e) => {
          e.preventDefault();
          requestClose();
        }}
        onPointerDownOutside={(e) => {
          e.preventDefault();
          requestClose();
        }}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{t("employeeEdit.title")}</DialogTitle>
          <DialogDescription>
            {t("employeeEdit.description", {
              name: detail.employee.fullName,
              fileNumber: detail.employee.fileNumber,
            })}
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={(v) => setTab(v as EditSection)}>
          <TabsList>
            <TabsTrigger value="work">{t("employeeEdit.sections.work")}</TabsTrigger>
            {canSeePersonal && (
              <TabsTrigger value="personal">{t("employeeEdit.sections.personal")}</TabsTrigger>
            )}
            {access.personal && (
              <TabsTrigger value="sensitive">{t("employeeEdit.sections.sensitive")}</TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="work" className="space-y-3 pt-2">
            {readOnlyNote(access.work)}
            <RequiredLegend />
            <fieldset disabled={!access.work || saving} className="grid gap-3 sm:grid-cols-2">
              <Field
                id={fid("firstName")}
                label={t("employeeEdit.fields.firstName")}
                required
                error={errorFor("work", "firstName")}
              >
                <Input
                  id={fid("firstName")}
                  value={w.firstName}
                  onChange={(e) => setField("work", "firstName", e.target.value)}
                />
              </Field>
              <Field
                id={fid("lastName")}
                label={t("employeeEdit.fields.lastName")}
                error={errorFor("work", "lastName")}
              >
                <Input
                  id={fid("lastName")}
                  value={w.lastName}
                  onChange={(e) => setField("work", "lastName", e.target.value)}
                />
              </Field>
              <Field
                id={fid("workEmail")}
                label={t("employeeEdit.fields.workEmail")}
                error={errorFor("work", "workEmail")}
                hint={w.workEmail.trim() ? undefined : t("employeeEdit.hints.noWorkEmail")}
              >
                <Input
                  id={fid("workEmail")}
                  type="email"
                  value={w.workEmail}
                  onChange={(e) => setField("work", "workEmail", e.target.value)}
                />
              </Field>
              <Field id={fid("position")} label={t("employeeEdit.fields.position")}>
                <Input
                  id={fid("position")}
                  list={fid("positions")}
                  value={w.position}
                  onChange={(e) => setField("work", "position", e.target.value)}
                />
                <datalist id={fid("positions")}>
                  {catalog.positions.map((x) => (
                    <option key={x} value={x} />
                  ))}
                </datalist>
              </Field>
              <Field
                id={fid("departmentName")}
                label={t("employeeEdit.fields.department")}
                required
                error={errorFor("work", "departmentName")}
              >
                <Input
                  id={fid("departmentName")}
                  list={fid("departments")}
                  value={w.departmentName}
                  onChange={(e) => setField("work", "departmentName", e.target.value)}
                />
                <datalist id={fid("departments")}>
                  {catalog.departments.map((d) => (
                    <option key={d.id} value={d.name} />
                  ))}
                </datalist>
              </Field>
              <Field id={fid("managerId")} label={t("employeeEdit.fields.manager")}>
                <select
                  id={fid("managerId")}
                  className={SELECT_CLASS}
                  value={w.managerId}
                  onChange={(e) => setField("work", "managerId", e.target.value)}
                >
                  <option value="">{t("employeeEdit.none")}</option>
                  {managers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.fileNumber})
                    </option>
                  ))}
                  {w.managerId && !managers.some((m) => m.id === w.managerId) && (
                    <option value={w.managerId}>
                      {detail.employee.managerName ?? w.managerId}
                    </option>
                  )}
                </select>
              </Field>
              <Field id={fid("country")} label={t("employeeEdit.fields.country")}>
                <Input
                  id={fid("country")}
                  list={fid("countries")}
                  value={w.country}
                  onChange={(e) => setField("work", "country", e.target.value)}
                />
                <datalist id={fid("countries")}>
                  {[...new Set(catalog.locations.map((l) => l.country))].map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </Field>
              <Field id={fid("city")} label={t("employeeEdit.fields.city")}>
                <Input
                  id={fid("city")}
                  list={fid("cities")}
                  value={w.city}
                  onChange={(e) => setField("work", "city", e.target.value)}
                />
                <datalist id={fid("cities")}>
                  {[...new Set(catalog.locations.map((l) => l.city).filter(Boolean))].map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </Field>
              <Field
                id={fid("modality")}
                label={t("employeeEdit.fields.modality")}
                required
                error={errorFor("work", "modality")}
              >
                <select
                  id={fid("modality")}
                  className={SELECT_CLASS}
                  value={w.modality}
                  onChange={(e) =>
                    setField("work", "modality", e.target.value as typeof w.modality)
                  }
                >
                  {WORK_MODALITIES.map((m) => (
                    <option key={m} value={m}>
                      {t(`employeeEdit.modality.${m}`)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id={fid("contractType")} label={t("employeeEdit.fields.contractType")}>
                <select
                  id={fid("contractType")}
                  className={SELECT_CLASS}
                  value={w.contractType}
                  onChange={(e) =>
                    setField("work", "contractType", e.target.value as typeof w.contractType)
                  }
                >
                  <option value="">{t("employeeEdit.none")}</option>
                  {CONTRACT_TYPES.map((m) => (
                    <option key={m} value={m}>
                      {t(`employeeEdit.contractType.${m}`)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id={fid("workSchedule")} label={t("employeeEdit.fields.workSchedule")}>
                <select
                  id={fid("workSchedule")}
                  className={SELECT_CLASS}
                  value={w.workSchedule}
                  onChange={(e) =>
                    setField("work", "workSchedule", e.target.value as typeof w.workSchedule)
                  }
                >
                  <option value="">{t("employeeEdit.none")}</option>
                  {WORK_SCHEDULES.map((m) => (
                    <option key={m} value={m}>
                      {t(`employeeEdit.workSchedule.${m}`)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id={fid("gender")} label={t("employeeEdit.fields.gender")}>
                <select
                  id={fid("gender")}
                  className={SELECT_CLASS}
                  value={w.gender}
                  onChange={(e) => setField("work", "gender", e.target.value as typeof w.gender)}
                >
                  <option value="">{t("employeeEdit.none")}</option>
                  {GENDERS.map((m) => (
                    <option key={m} value={m}>
                      {t(`employeeEdit.gender.${m}`)}
                    </option>
                  ))}
                </select>
              </Field>
              {w.gender === "other" && (
                <Field id={fid("genderOther")} label={t("employeeEdit.fields.genderOther")}>
                  <Input
                    id={fid("genderOther")}
                    value={w.genderOther}
                    onChange={(e) => setField("work", "genderOther", e.target.value)}
                  />
                </Field>
              )}
              <Field
                id={fid("birthDate")}
                label={t("employeeEdit.fields.birthDate")}
                error={errorFor("work", "birthDate")}
              >
                <Input
                  id={fid("birthDate")}
                  type="date"
                  max={today}
                  value={w.birthDate}
                  onChange={(e) => setField("work", "birthDate", e.target.value)}
                />
              </Field>
              <Field
                id={fid("hireDate")}
                label={t("employeeEdit.fields.hireDate")}
                required
                error={errorFor("work", "hireDate")}
                hint={hireDateEditable ? undefined : t("employeeEdit.hints.hireDateLocked")}
              >
                <Input
                  id={fid("hireDate")}
                  type="date"
                  disabled={!hireDateEditable}
                  value={w.hireDate}
                  onChange={(e) => setField("work", "hireDate", e.target.value)}
                />
              </Field>
              {effectiveBounds && (
                <Field
                  id={fid("effectiveOn")}
                  label={t("employeeEdit.fields.effectiveOn")}
                  required
                  error={errorFor("work", "effectiveOn")}
                  hint={t("employeeEdit.hints.effectiveOn")}
                >
                  <Input
                    id={fid("effectiveOn")}
                    type="date"
                    min={effectiveBounds.min}
                    max={effectiveBounds.max}
                    value={effectiveValue}
                    onChange={(e) => {
                      setEffectiveOn(e.target.value);
                      setTouched((st) => ({ ...st, effectiveOn: true }));
                      setServerErrors((st) => ({ ...st, effectiveOn: undefined }));
                    }}
                  />
                </Field>
              )}
            </fieldset>
          </TabsContent>

          {canSeePersonal && (
            <TabsContent value="personal" className="space-y-3 pt-2">
              {readOnlyNote(access.personal)}
              <fieldset disabled={!access.personal || saving} className="grid gap-3 sm:grid-cols-2">
                <Field
                  id={fid("personalEmail")}
                  label={t("employeeEdit.fields.personalEmail")}
                  error={errorFor("personal", "personalEmail")}
                >
                  <Input
                    id={fid("personalEmail")}
                    type="email"
                    value={p.personalEmail}
                    onChange={(e) => setField("personal", "personalEmail", e.target.value)}
                  />
                </Field>
                <Field id={fid("phone")} label={t("employeeEdit.fields.phone")}>
                  <Input
                    id={fid("phone")}
                    value={p.phone}
                    onChange={(e) => setField("personal", "phone", e.target.value)}
                  />
                </Field>
                <Field id={fid("nationality")} label={t("employeeEdit.fields.nationality")}>
                  <Input
                    id={fid("nationality")}
                    value={p.nationality}
                    onChange={(e) => setField("personal", "nationality", e.target.value)}
                  />
                </Field>
                <Field
                  id={fid("residenceCountry")}
                  label={t("employeeEdit.fields.residenceCountry")}
                >
                  <Input
                    id={fid("residenceCountry")}
                    value={p.residenceCountry}
                    onChange={(e) => setField("personal", "residenceCountry", e.target.value)}
                  />
                </Field>
                <Field id={fid("nativeLanguage")} label={t("employeeEdit.fields.nativeLanguage")}>
                  <select
                    id={fid("nativeLanguage")}
                    className={SELECT_CLASS}
                    value={p.nativeLanguage}
                    onChange={(e) =>
                      setField(
                        "personal",
                        "nativeLanguage",
                        e.target.value as typeof p.nativeLanguage,
                      )
                    }
                  >
                    <option value="">{t("employeeEdit.none")}</option>
                    {LANGUAGE_CODES.map((m) => (
                      <option key={m} value={m}>
                        {t(`employeeEdit.language.${m}`)}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="flex items-end gap-3">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={p.hasChildren}
                      onChange={(e) => setField("personal", "hasChildren", e.target.checked)}
                    />
                    {t("employeeEdit.fields.hasChildren")}
                  </label>
                  {p.hasChildren && (
                    <Input
                      aria-label={t("employeeEdit.fields.childrenCount")}
                      className={cn(
                        "w-20",
                        errorFor("personal", "childrenCount") && "border-destructive",
                      )}
                      type="number"
                      min={1}
                      max={30}
                      value={p.childrenCount}
                      aria-invalid={Boolean(errorFor("personal", "childrenCount"))}
                      onChange={(e) => setField("personal", "childrenCount", e.target.value)}
                    />
                  )}
                  {p.hasChildren && errorFor("personal", "childrenCount") && (
                    <p role="alert" className="text-[11px] text-destructive">
                      {errorFor("personal", "childrenCount")}
                    </p>
                  )}
                </div>
                <div className="flex items-end gap-3 sm:col-span-2">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={p.hasUniversity}
                      onChange={(e) => setField("personal", "hasUniversity", e.target.checked)}
                    />
                    {t("employeeEdit.fields.hasUniversity")}
                  </label>
                  {p.hasUniversity && (
                    <Input
                      aria-label={t("employeeEdit.fields.career")}
                      placeholder={t("employeeEdit.fields.career")}
                      value={p.career}
                      onChange={(e) => setField("personal", "career", e.target.value)}
                    />
                  )}
                </div>
              </fieldset>
            </TabsContent>
          )}

          {access.personal && (
            <TabsContent value="sensitive" className="space-y-3 pt-2">
              {detail.sensitiveUnavailable ? (
                <p role="status" className="text-xs text-muted-foreground">
                  {t("people.errors.encryption_unavailable")}
                </p>
              ) : (
                <>
                  <p className="text-xs text-muted-foreground">
                    {t("employeeEdit.hints.sensitive")}
                  </p>
                  <fieldset
                    disabled={!access.sensitive || saving}
                    className="grid gap-3 sm:grid-cols-2"
                  >
                    <Field id={fid("documentType")} label={t("employeeEdit.fields.documentType")}>
                      <select
                        id={fid("documentType")}
                        className={SELECT_CLASS}
                        value={s.documentType}
                        onChange={(e) =>
                          setField(
                            "sensitive",
                            "documentType",
                            e.target.value as typeof s.documentType,
                          )
                        }
                      >
                        <option value="">{t("employeeEdit.none")}</option>
                        {DOCUMENT_TYPES.map((m) => (
                          <option key={m} value={m}>
                            {t(`employeeEdit.documentType.${m}`)}
                          </option>
                        ))}
                      </select>
                    </Field>
                    {SECRET_FIELDS.map((k) => (
                      <Field
                        key={k}
                        id={fid(k)}
                        label={t(`employeeEdit.fields.${k}`)}
                        error={errorFor("sensitive", k)}
                      >
                        <Input
                          id={fid(k)}
                          autoComplete="off"
                          value={s[k]}
                          placeholder={maskSecret(detail.sensitive?.[k]) || t("employeeEdit.empty")}
                          onChange={(e) => setField("sensitive", k, e.target.value)}
                        />
                      </Field>
                    ))}
                    <Field id={fid("bankName")} label={t("employeeEdit.fields.bankName")}>
                      <Input
                        id={fid("bankName")}
                        value={s.bankName}
                        onChange={(e) => setField("sensitive", "bankName", e.target.value)}
                      />
                    </Field>
                  </fieldset>
                </>
              )}
            </TabsContent>
          )}
        </Tabs>

        <DialogFooter>
          <Button variant="outline" onClick={requestClose} disabled={saving}>
            {t("employeeEdit.cancel")}
          </Button>
          {(access.work || access.personal) && (
            <Button onClick={save} disabled={!dirty || saving} aria-busy={saving}>
              {saving ? t("employeeEdit.saving") : t("employeeEdit.save")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>

      <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("employeeEdit.discard.title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("employeeEdit.discard.description")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("employeeEdit.discard.keep")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setForms(initial);
                onClose();
              }}
            >
              {t("employeeEdit.discard.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
