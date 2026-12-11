export default {
  add: "Add past change",
  title: "Add past change",
  description:
    "Record earlier changes without touching the current value. Load them from newest to oldest: for example, if Ana started as Analyst, was Senior Analyst from March 2023 and is Lead since June 2024, first load “Lead since 2024-06”, then “Senior Analyst since 2023-03” and last “Analyst since the start date”.",
  effectiveOn: "Effective from",
  effectiveOnRule:
    "Between the hire date ({hire}) and {max} (yesterday, or the exit date if earlier). A change from today on is entered with Edit, with an effective date.",
  fieldsLegend: "Data that changed (at least one)",
  reason: "Reason",
  reasonHint: "Do not write health or personal data: anyone with record access reads it.",
  includeField: "Include",
  affectsCurrentWarning:
    "This changes the current value of: {fields}. Use Edit with an effective date.",
  save: "Save",
  cancel: "Cancel",
  saved: "Past change saved.",
  noFields: "Pick at least one field.",
  voidTitle: "Void change",
  voidDescription: "The change stays recorded as voided, with the reason.",
  voidReason: "Reason for voiding",
  voidConfirm: "Void",
  voided: "Change voided.",
  voidAffectsCurrent:
    "It can't be voided: it would change the current value. Fix it with Edit and an effective date.",
} as const;
