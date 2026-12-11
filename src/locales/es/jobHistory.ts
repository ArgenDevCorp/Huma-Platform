export default {
  add: "Agregar cambio histórico",
  title: "Agregar cambio histórico",
  description:
    "Registrá cambios anteriores sin tocar el dato actual. Cargalos de lo más nuevo a lo más viejo: por ejemplo, si Ana entró como Analista, fue Analista Sr desde marzo de 2023 y es Líder desde junio de 2024, cargá primero «Líder desde 2024-06», después «Analista Sr desde 2023-03» y por último «Analista desde la fecha de ingreso».",
  effectiveOn: "Desde cuándo rigió",
  effectiveOnRule:
    "Entre la fecha de ingreso ({hire}) y el {max} (ayer, o la baja si fue antes). Un cambio de hoy en adelante se carga con Editar, con fecha efectiva.",
  fieldsLegend: "Datos que cambiaron (al menos uno)",
  reason: "Motivo",
  reasonHint:
    "No escribas datos de salud ni datos personales: lo lee cualquiera con acceso al legajo.",
  includeField: "Incluir",
  affectsCurrentWarning: "Esto cambia el dato actual de: {fields}. Usá Editar con fecha efectiva.",
  save: "Guardar",
  cancel: "Cancelar",
  saved: "Cambio histórico guardado.",
  noFields: "Elegí al menos un dato.",
  voidTitle: "Anular cambio",
  voidDescription: "El cambio queda registrado como anulado, con el motivo.",
  voidReason: "Motivo de la anulación",
  voidConfirm: "Anular",
  voided: "Cambio anulado.",
  voidAffectsCurrent:
    "No se puede anular: cambiaría el dato actual. Corregilo con Editar con fecha efectiva.",
} as const;
