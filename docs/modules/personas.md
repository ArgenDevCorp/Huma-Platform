# Personas: ingresos, onboarding y bajas (tanda "personas", 2026-12)

Complementa [B13](../plan/B13-personas.md) y [B22](../plan/B22-unificacion-legajo-nomina.md)
con los cambios de la tanda de backlog PL-01, PL-02, PL-04, PL-07, PL-10 a PL-13.

## Etapas

`upcoming_hire` → `onboarding` → `active` → `offboarding` → `exited`. El ciclo de vida que se
muestra (`deriveLifecycle` y la vista `employee_roster`) es: próximo ingreso, activo, en proceso
de baja y baja. Una persona con etapa `exited` es siempre "Baja", aunque su fecha de baja sea
futura (es el caso de un ingreso cancelado).

## Iniciar y finalizar onboarding (PL-01, PL-02)

- "Iniciar onboarding" se ofrece para toda persona en `upcoming_hire`, **también después de su
  fecha de ingreso**. No hay tarea programada que cambie etapas.
- Esas personas aparecen en Onboarding con la marca "Ingreso sin onboarding iniciado"
  (`onboardingNotStarted`).
- "Finalizar onboarding" está en la tarjeta de la persona y en el encabezado de su checklist
  (Onboarding: edición). Pide confirmación y dice cuántas tareas visibles quedan pendientes
  (`pendingStepCount`). Usa `complete_onboarding` (pasa a activo y escribe `audit_log`).
- Antes de la fecha de ingreso el botón se muestra deshabilitado, con la explicación como texto
  visible debajo (sirve también en pantallas táctiles; `onboardingLifecycleButton`). La base
  también lo rechaza: `complete_onboarding` devuelve `invalid_transition` si la fecha de ingreso
  es futura.
- Después de finalizar, la pantalla selecciona al siguiente ingreso de la lista y, si se había
  llegado con `?person=` a esa persona, quita el parámetro (`selectionAfterFinish`). Si otra
  pestaña ya la finalizó o canceló, se recarga la lista y se cierra el diálogo.

## Cancelar un ingreso (PL-04)

- "Cancelar ingreso" aparece en el menú de la fila de Personas y en las acciones de la ficha,
  para personas en `upcoming_hire` o en `onboarding` antes de su fecha de ingreso, con
  Nómina o Legajos: edición (`canCancelHire`).
- Pide un motivo (1 a 200 caracteres) y llama a `public.cancel_hire` (security definer):
  - etapa `exited`, `exit_date = hire_date`, `employees.hire_cancelled = true` y una fila en
    `exit_details` con `exit_type = 'hire_cancelled'`, estado completado y el motivo;
  - revoca los enlaces de preboarding vivos;
  - evento de historia `hire_cancelled` (sin el motivo) y `audit_log`
    `employee.hire_cancelled` (`fromStage`, `hireDate`, `revokedLinks`).
- Nunca se borra nada: la persona sale de las listas activas (Actuales, Próximos ingresos,
  Onboarding y Offboarding) y queda para auditoría en las vistas Bajas y Todos de Personas, con
  tipo de baja "Ingreso cancelado" (también se puede filtrar por ese tipo).
- La marca es `employees.hire_cancelled` (columna `hire_cancelled` de `employee_roster`), no el
  tipo de baja: `exit_details` solo lo leen Nómina, Offboarding y Métricas, y `redactRosterRow`
  lo borra para el resto. La marca no es sensible (el evento `hire_cancelled` ya se ve con
  Legajos) y la ven todos los que ven Personas, así que nadie ve un ingreso cancelado como
  ingreso o baja. Solo la escribe `cancel_hire` (y `reopen_cancelled_hire` la limpia);
  `start_offboarding` rechaza el tipo `hire_cancelled`.
- No cuenta como ingreso ni como baja: ni en los contadores de Personas, ni en las métricas
  (`analytics_people`), ni en la salud del onboarding (bajas tempranas de `onboarding_health`),
  ni en las novedades de Inicio, ni en los eventos del calendario (`peopleEvents`), ni en Saldos
  de vacaciones (`inBalancesYear`), ni en Convenios. `start_onboarding` y `reactivate_employee`
  la rechazan (`invalid_transition`).
- "Reabrir ingreso" (ficha, Nómina o Legajos: edición, `canReopenHire`) llama a
  `public.reopen_cancelled_hire`: vuelve a `upcoming_hire` con la misma fecha (se puede editar
  en el legajo), marca como cancelada la fila de `exit_details`, evento `hire_reopened` y
  `audit_log` `employee.hire_reopened`. Los enlaces de preboarding revocados siguen revocados.
- Para volver a contratar a la misma persona hay que reabrir su ingreso: el legajo cancelado
  conserva el mail corporativo, la referencia externa y el documento, que son únicos por empresa
  (y los recibos se asignan por el índice ciego del documento). Por eso no se liberan; el diálogo
  de cancelar lo explica y el alta nueva avisa cuando el mail es de un ingreso cancelado.
- Si la persona venía de Selección, su postulación sigue como "contratada"; no se toca.

## Plantillas de checklist (PL-07)

Ver [Ajustes → Plantillas de checklist](configuracion.md#plantillas-de-checklist-pl-07).

## Otros arreglos de la tanda

- PL-10, Generar documentos: si falla la carga de plantillas se muestra un error con
  "Reintentar" (antes decía "No hay plantillas publicadas"). Sin plantillas, quien edita
  Plantillas ve "Crear plantilla" (`/dashboard/templates?tab=documents`) y el resto, que se lo
  pida a un administrador (`templatesListState`).
- PL-11, Administración: dar o quitar acceso total (propietario o administrador) y suspender piden
  confirmación con lo que la persona gana o pierde (`roleChangeConfirmation`,
  `statusChangeConfirmation`). Hacer propietario a alguien no le quita el rol al propietario actual:
  la empresa pasa a tener un propietario más. Líder ↔ miembro y reactivar se aplican sin confirmar.
- PL-12, ficha de una persona: "Volver" lleva a la lista como se dejó (vista, búsqueda,
  filtros, orden y página). La última búsqueda se guarda por empresa en `sessionStorage` y se
  vuelve a validar con `parsePeopleSearch` al leerla.
- PL-13, Inicio: si fallan las novedades de la semana se muestra un error con "Reintentar" en
  lugar de "no hay ingresos / bajas / eventos" (`homeNewsView`).
