export default {
  errors: {
    unauthenticated: "Tu sesión expiró. Volvé a iniciar sesión.",
    forbidden: "No tenés permiso para realizar esta acción.",
    not_found: "No encontramos a esa persona.",
    invalid: "Revisá los datos ingresados.",
    invalid_transition: "Esa acción no está disponible para el estado actual de la persona.",
    stale_version: "Alguien más actualizó este checklist. Recargamos la última versión.",
    duplicate_email: "Ya existe una persona con ese correo corporativo.",
    duplicate_document: "Ya existe una persona con ese número de documento.",
    absence_overlap: "Esa persona ya tiene una ausencia en esas fechas.",
    holiday_exists: "Ya hay un día cargado en esa fecha para esa sede.",
    agreement_in_use:
      "El convenio está en uso (predeterminado o asignado a personas activas): reasignalas antes de archivarlo.",
    employee_exited: "La persona ya no está en la empresa.",
    account_exists:
      "Esa persona ya tiene acceso al portal (o el usuario ya está vinculado a otro legajo).",
    email_not_in_record: "El mail tiene que ser el laboral o el personal cargado en el legajo.",
    too_many_sends: "Esta invitación ya se envió 5 veces: creá una nueva.",
    email_quota_exceeded: "Se alcanzó el límite diario de mails. Probá mañana.",
    affects_current: "Esto cambiaría el dato actual: usá Editar con fecha efectiva.",
    effective_before_last_change:
      "La fecha es anterior al último cambio registrado de ese dato. Usá 'Agregar cambio histórico' en Historia.",
    compensation_duplicate_day: "Ya hay un sueldo cargado para esa fecha.",
    failed: "No pudimos completar la operación. Intentá de nuevo.",
    encryption_unavailable:
      "Los datos sensibles no están disponibles en este momento. El resto del legajo funciona normalmente.",
  },
  loading: "Cargando personas…",
  empty: "Todavía no hay personas cargadas.",
  noAccess: "No tenés acceso a los datos de personas.",
};
