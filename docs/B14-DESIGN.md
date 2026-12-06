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

## Parte B (pendiente)

Solicitudes y aprobación de ausencias (T4–T9): migraciones `20270101000200`/`0300` y
`20270104002000_b14_holidays_balance.sql`, `/r/$token`, pantallas del portal y de RR.HH.
Se rige por el plan sin cambios hasta que se construya.
