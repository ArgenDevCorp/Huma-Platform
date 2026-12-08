# B19. Diseño implementado (legajo 360 con línea de tiempo)

Plan: [`docs/plan/B19-legajo-timeline.md`](./plan/B19-legajo-timeline.md). Se aplicaron los
valores "por defecto si no decidís": sueldos **sí**, cifrados (sobre B10) y visibles solo con
`payroll:edit`.

## Qué se construyó

- **Historia laboral** (`20270106000000_job_history.sql`): tabla append-only
  `employee_job_history` (baseline, cambio, histórico), triggers sobre `employees` que crean el
  baseline y registran cada cambio con la fecha efectiva (`huma.job_effective_on`),
  `update_employee` con `effectiveOn`, RPC `add_job_history_entry` / `void_job_history_entry`
  y backfill desde los eventos existentes.
- **Privacidad de identidad** (`20270106000010_lifecycle_identity_privacy.sql`): los eventos
  `profile_updated` ya no guardan valores de nombre ni género (marcador `identity`); la
  migración reescribe los eventos viejos (irreversible) y deja una fila de auditoría por org.
- **Compensación** (`20270106000100_compensation.sql`): `employee_compensations` con el monto
  en sobre B10 (`v1.<ver>.<iv>.<ct>`, AAD por fila), `record_compensation`, `void_compensation`
  y `reseal_compensation_row` para la rotación. Ver `docs/B10-ENCRYPTION.md` sección 12.
  Desde `20270117000000_b19_security_fixes.sql`, `record_compensation` es solo `service_role`
  (el Worker, con el actor explícito) y el tipo de baja ya no se guarda en los eventos
  `offboarding_started` (se lee de `exit_details`).
- **Lecturas de la línea de tiempo** (`20270106000200_timeline_reads.sql`):
  `employee_survey_invitations` (solo campaña e invitación, nunca respuestas).
- **Servidor** `src/server/timeline/` (fusión de fuentes, sanitizado y vista a una fecha),
  `src/server/job-history/`, `src/server/compensation/`.
- **UI**: pestañas "Historia" (records o payroll view) y "Sueldo" (payroll edit) en la ficha;
  campo "Desde cuándo rige" en Editar; alta y anulación de cambios históricos; tarjeta "Así
  estaba el …".
- **Demo**: `admin:seed-demo` carga historia laboral para un tercio de la demo y sueldos solo si
  hay `DATA_MASTER_KEY`.

## Diferencias con el plan (T0)

- `EmployeeDetail.events` ya lo había quitado B22.
- `update_employee` y `delete_retired_org_key` estaban definidos solo en migraciones viejas; se
  redefinen completos en las de B19.
- Los recibos de B15 ya están filtrados por RLS vía `batch_module`.
- Fuentes agregadas: documentos generados (`generated_documents`) y convenios
  (`employee_labor_agreements`).
- La línea de exportación de `employee_compensations` se agregó junto con T1.
- `fields_submitted` del preboarding y `proof_file_id` de ausencias solo se cuentan o se
  convierten en booleano; nunca salen del servidor.
- Fuentes de B14 parte B y B20 (sumadas después del merge de esos bloques, sin migración):
  - `absence_request` (`absences:view`): tipo, fechas, estado y fecha de decisión de
    `absence_requests`; nunca `notes`, `decision_comment` ni comprobante. Sin "por ...": solo
    la persona envía (`submit_absence_request` desde su cuenta de portal, que no tiene
    membresía ni perfil legible). Un aviso (`kind = 'notice'`) se muestra como "Aviso, sin
    aprobación". Una solicitud aprobada también aparece como ausencia (fila de `absences` con
    `request_id`): son dos hechos distintos (el pedido y la ausencia).
  - `onboarding_pulse` (`onboarding:view`): solo invitaciones reales de
    `onboarding_pulse_status` (audiencia, día, enviado/respondido/vencido/revocado); nunca
    respuestas ni señal de atención; las proyectadas no son historia.
  - `onboarding_step` (`onboarding:view`): pasos visibles hechos con `doneOn` sellado por el
    servidor (`employee_checklists`, RLS por tipo).
- T9 (revisión de seguridad) del segundo PR: permisos por fuente con test, sin notas,
  comentarios, respuestas ni pasos ocultos en la respuesta del servidor (probado como owner,
  miembro con `records:view`, con `absences:view`, con `onboarding:view` y sin acceso: 403).

## Pendientes que dependen de vos o de un proveedor

- Medir CPU del Worker con legajos grandes (la línea de tiempo trunca por fuente) y decidir el
  plan Paid de Workers si hace falta.
- Puntos legales marcados "verificar" en el plan (sueldo informativo vs. libro del art. 52 LCT,
  antigüedad con reincorporación).
- La reescritura de eventos de identidad es irreversible: revisar antes de aplicar en
  producción.
- Smoke test en staging después del merge (con `DATA_MASTER_KEY` de staging).
