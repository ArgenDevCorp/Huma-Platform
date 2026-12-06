# B14 — Contrato (T0)

Relevado contra `develop` al ejecutar la parte A. El plan vigente es
`docs/plan/B14-autoservicio-ausencias.md`; acá queda lo construido y dónde la realidad difiere.

## Regla de orden de migraciones

| Objeto redefinido                              | Última migración que lo toca | Dónde lo redefine B14                               |
| ---------------------------------------------- | ---------------------------- | --------------------------------------------------- |
| `email_render_context`, checks del outbox      | `20261222000100_buddy.sql`   | `20270101000100_employee_portal.sql`                |
| `upsert_absence_type`                          | `20270104001000` (B17)       | `20270104002000_b14_holidays_balance.sql` (parte B) |
| `add_business_days`, `vacation_balance_inputs` | B17                          | `20270104002000_b14_holidays_balance.sql` (parte B) |

Los archivos `20270101*` no referencian objetos de B17 ni de B22.

## Parte A (construida)

- `20270101000000_employee_portal_enums.sql`: `email_kind` suma `portal_invitation`.
- `20270101000100_employee_portal.sql`: `employee_accounts` (origen `portal_invitation` |
  `member_link`), `portal_invitations` (solo nonce y `sha256(token)`; sin grant de columna para
  `token_hash`/`token_nonce`; columna `accepted_user_id`), `private.current_employee(org)`,
  `private.write_portal_audit(...)`, trigger de egreso que revoca cuentas e invitaciones, cupo
  `private.portal_invite_capacity` (tope diario − 100 de reserva − filas no suprimidas de hoy).
- RPC: `portal_accounts`, `portal_me`, `create_portal_invitations(p_org, p_items, p_ip)`,
  `list_portal_access`, `resend_portal_invitation` (máx. 5 envíos), `revoke_portal_invitation`,
  `revoke_employee_account`, `portal_invite_addresses`, `portal_invite_candidates`,
  `link_member_employee`, `unlink_member_employee`, `list_member_employee_links`; solo
  `service_role`: `portal_invitation_preview`, `portal_invitation_accept`, `portal_orphan_users`.
- Sesión: `Session.employeeAccounts`; `toClient` lo expone; `login` acepta usuarios con cuenta de
  portal y devuelve `home` (`/dashboard` o `/portal`); cookie `huma-portal-org`.
- Aceptación: `/auth/accept-portal?token=` (token de 43 caracteres), crea el usuario con el mail
  de la invitación (no editable) o vincula uno existente con el mismo mail.
- Portal: `/portal` (shell mobile-first, selector de organización) y `/portal/` (inicio).
  `/dashboard` redirige al portal a quien solo tiene cuenta de portal.
- RR.HH.: tarjeta de acceso en el resumen del legajo, invitación masiva en Personas,
  vínculo miembro-legajo en Administración (owner/admin, sugiere por mail laboral, confirma).
- Cron `portal.purge_orphans` (05:10 UTC): usuarios sin cuenta viva ni membresía hace 90 días,
  máx. 20 por corrida, re-chequeo antes de borrar.
- Errores nuevos (409): `employee_exited`, `account_exists`, `email_not_in_record`,
  `too_many_sends`, `email_quota_exceeded`.

## Diferencias con el plan

- `create_portal_invitations` no tiene `p_send`: siempre encola el mail; si no entra en el cupo
  devuelve `{status:'email_quota_exceeded', available}` sin crear nada.
- Las copias de mails de sistema viven en `src/locales/{es,en}/email.ts`, no en `catalog.ts`.
- RPC extra: `portal_invite_addresses`, `portal_invite_candidates`, `list_member_employee_links`.
- La acción en la cabecera del legajo (`person-actions.tsx`) no se sumó: la tarjeta del resumen
  cubre invitar, reenviar y revocar.
- El sandbox de mails (#64) cubre los mails de B14: van por `email_outbox`, el worker suprime
  todo destinatario fuera de la allowlist de una org en sandbox y lo suprimido no cuenta para
  el tope diario. Una org de prueba con empleados falsos no consume cupo.
- `delete-org` en el camino "ya borrada" solo usa los huérfanos registrados (miembros).

## Parte B (construida)

Solicitudes y aprobación de ausencias (T4 a T9). T10 (revisión de seguridad) queda pendiente.

- **Migraciones:** `20270101000200_absence_requests_enums.sql` (estados, motivos de asignación,
  `self_service`), `20270101000300_absence_requests.sql` (tablas, RPC del portal, del aprobador,
  de RR.HH., delegaciones, links de acción y sweep), `20270104002000_b14_holidays_balance.sql`
  (saldo por período de B17 con pendientes y feriados) y `20270110000000` (los `check` del
  outbox con los cinco tipos de mail nuevos). Tests pgTAP: `b14_absence_requests`,
  `b14_absence_actions` y `b17_b14_holidays`.
- **Tablas:** `absence_request_settings` (sin fila = apagado), `absence_requests`,
  `absence_request_assignments`, `absence_approval_delegations` y `absence_action_links` (solo
  `service_role`; hash del token y nonce, nunca el token). Las cuatro primeras entran en el
  export por empresa; los links quedan excluidos.
- **Flujo:** el colaborador pide desde `/portal` (saldo con pendientes, avisos de convenio y
  mínimo, `over_balance` salvo que la empresa permita saldo negativo); la RPC asigna al líder
  (o a su delegado), o a la cola de RR.HH. si no hay líder activo. Tras cada alta, edición o
  reasignación el servidor llama `absence_assignment_notify` por el cliente admin y encola
  `absence_request_pending` con un link derivado (`absence_action`, `/r/<token>`, 7 días, un
  solo uso). El cron `absence_requests.run` reintenta las asignaciones sin aviso, recuerda,
  escala (3 días hábiles: jefe del jefe, después RR.HH.) y vence los links.
- **`/r/$token`:** página pública sin sesión; GET nunca decide; muestra fechas, saldo después
  del pedido, avisos y hasta 10 personas del equipo ausentes (sin notas). Aprobar por encima
  del saldo pide confirmación; rechazar exige comentario.
- **Pantallas:** `/portal` (saldo y botones), `/portal/requests`, `/portal/team` (aprobaciones,
  calendario, delegación), pestaña "Solicitudes" en `/dashboard/absences`, bloque en el legajo
  y sección en Configuración.
- **Errores nuevos:** `request_overlap`, `notice_too_short`, `below_min_days`, `over_balance`,
  `self_approval`, `portal_disabled`, `too_many_pending`, `rate_limited`, `blackout_blocked` y
  `delegation_overlap`.

### Diferencias con el plan (parte B)

- Comprobantes desde el portal: la carga queda apagada (`portal_proofs`) hasta el texto legal
  sobre certificados médicos; el backend acepta el flag pero la UI no ofrece subir archivos.
- La página `/r/$token` cambia el idioma de la interfaz al de la empresa; si el aprobador tenía
  otra preferencia guardada en ese navegador, queda cambiada.
- El pedido pendiente se excluye del cálculo de saldo en `/r/$token` por sus fechas (su id no
  llega a la página); dos pendientes nunca se superponen (decisión 14).
