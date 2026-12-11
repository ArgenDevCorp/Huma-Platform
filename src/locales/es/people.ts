export default {
  cancelHire: {
    action: "Cancelar ingreso",
    title: "¿Cancelar el ingreso de {name}?",
    description:
      "Usalo cuando el ingreso del {date} no se concreta. El legajo no se borra: pasa a Bajas como “Ingreso cancelado”, sale de Onboarding y de los listados activos, y los links de pre-boarding dejan de funcionar. Si te equivocaste o la persona finalmente ingresa, reabrí el ingreso desde su legajo: no cargues uno nuevo, porque el mail corporativo y el documento siguen siendo de este legajo.",
    reason: "Motivo",
    reasonPlaceholder: "Por ejemplo: rechazó la oferta",
    reasonHint_one: "Te queda {count} carácter.",
    reasonHint_other: "Te quedan {count} caracteres.",
    back: "Volver",
    confirm: "Cancelar ingreso",
    done: "Cancelaste el ingreso de {name}.",
  },
  reopenHire: {
    action: "Reabrir ingreso",
    title: "¿Reabrir el ingreso de {name}?",
    description:
      "Vuelve a figurar como próximo ingreso con fecha {date}; si cambió, editala en el legajo. Los links de pre-boarding anteriores siguen sin funcionar: generá uno nuevo si hace falta. Queda registrado en la auditoría.",
    back: "Volver",
    confirm: "Reabrir ingreso",
    done: "Reabriste el ingreso de {name}.",
  },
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
    request_overlap: "Ya hay una solicitud pendiente en esas fechas.",
    notice_too_short: "La solicitud no cumple la anticipación mínima de ese tipo de ausencia.",
    below_min_days:
      "El pedido es más corto que el mínimo de días de ese tipo. Pedile a RR.HH. si necesitás menos.",
    over_balance: "El pedido supera los días disponibles.",
    self_approval: "No podés aprobar tu propia solicitud.",
    portal_disabled: "Tu empresa todavía no habilitó los pedidos de ausencias.",
    too_many_pending:
      "Tenés demasiadas solicitudes pendientes. Esperá a que se resuelvan o retirá alguna.",
    rate_limited: "Demasiados intentos. Probá de nuevo en unos minutos.",
    blackout_blocked: "Esas fechas están bloqueadas por la empresa.",
    delegation_overlap: "Ya hay una delegación vigente en esas fechas.",
    failed: "No pudimos completar la operación. Intentá de nuevo.",
    encryption_unavailable:
      "Los datos sensibles no están disponibles en este momento. El resto del legajo funciona normalmente.",
  },
  loading: "Cargando personas…",
  empty: "Todavía no hay personas cargadas.",
  noAccess: "No tenés acceso a los datos de personas.",
};
