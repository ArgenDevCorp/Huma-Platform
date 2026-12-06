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
    failed: "No pudimos completar la operación. Intentá de nuevo.",
    encryption_unavailable:
      "Los datos sensibles no están disponibles en este momento. El resto del legajo funciona normalmente.",
  },
  loading: "Cargando personas…",
  empty: "Todavía no hay personas cargadas.",
  noAccess: "No tenés acceso a los datos de personas.",
};
