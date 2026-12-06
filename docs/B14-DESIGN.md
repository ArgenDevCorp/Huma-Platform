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

Solicitudes y aprobación de ausencias (T4 a T9). T10 (revisión de seguridad) hecha: ver la sección
"Revisión de seguridad (T10)" al final.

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

## Revisión de seguridad (T10)

Revisado sobre el PR #78 (enfoques 1 y 2 del plan) con `db reset` + `test db`, `db lint`, la base
armada en orden de merge (las cuatro migraciones de B14 aplicadas después de B15 a B22 con
`migration up --include-all`: mismo esquema salvo el orden de valores de enums y de columnas de
`absence_types`) y prueba en el navegador como colaborador, líder, owner, miembro con
`absences:view` y miembro sin acceso.

**Arreglado en la revisión**

- `run_absence_request_jobs` tomaba las 500 asignaciones abiertas más viejas de todas las
  empresas, incluidas las que después salteaba (cola de RR.HH., empresa apagada, todavía no
  vencidas): unas 500 pendientes viejas en la cola de una empresa frenaban escalaciones,
  recordatorios y limpiezas de todas las demás. Ahora solo entran a la ventana las filas con algo
  que hacer, y cada fila corre en su propio bloque (una que falla no corta el resto; devuelve
  `failed`).
- `absence_assignment_notify` procesa cada ítem en su propio bloque (decisión 19): un ítem que
  falla queda `failed`, se marca avisado (el contador "Por aprobar" es el respaldo) y no traba el
  lote ni el sweep.
- El link de `/r/` exige un aprobador alcanzable y con el mail laboral al que fue el link: si
  RR.HH. le borra ese mail o vence su `exit_date`, el link muere en el momento (antes esperaba al
  job).
- El aprobador del portal no puede leer `absence_request_settings` (RLS): el apagado de
  `vacation_warnings` ahora llega por `absence_request_context` y `absence_action_resolve`.
- Después de decidir en "Mi equipo" ya no se vuelve a pedir el detalle (daba 403 en la consola).
- Tests nuevos: ítem que falla en un lote, 501 asignaciones viejas de la cola sin frenar una
  escalación, aprobador viejo después de escalar (no decide ni lee el contexto), cuenta de portal
  llamando con el `p_org` o ids de otra empresa, lectura directa de las cinco tablas, link que
  muere sin mail laboral, e inyección de HTML y saltos de línea en mails.

**Verificado sin cambios**

- RLS habilitado y forzado en las cinco tablas nuevas, solo políticas de `select` con
  `absences:view`; `absence_action_links` sin grant (ni `service_role` lee la tabla directo).
  FKs compuestas con la organización en todas las referencias.
- Toda RPC de portal parte de `private.current_employee(p_org)`; las de RR.HH. de
  `require_access` / `can_access` (con su MFA); las de links, cron y render solo `service_role`.
  Las server functions repiten el control (`requirePortal` / `requireModule`): 403 probado como
  colaborador, líder, `absences:view` y sin acceso.
- Nadie aprueba lo propio (ruteo, delegación, reasignación y `absence_decide`, también con
  override). El aprobador viejo pierde la solicitud al escalar, reasignar o editar.
- `/r/$token`: GET sin efectos, solo el hash en la base, un uso, atado a la asignación, 7 días,
  rate limit por IP y por link, misma respuesta para todo link inválido, POST con CSRF (403 con
  `Origin` ajeno o `Sec-Fetch-Site: cross-site`), `no-referrer`. El token lo deriva solo el
  servidor (`absence_assignment_notify` no lo acepta de un usuario).
- Notas fuera de `audit_log`, mails, render vars y logs; mails con nombres y comentarios
  escapados y asuntos sin saltos de línea; el tipo nunca va en mails de un aviso (`notice`).
- Orden de migraciones: nada posterior en `develop` redefine las funciones que redefine
  `20270101000300`; `upsert_absence_type` combinada en `20270104002000`; checks del outbox en
  `20270110000000` con los valores de B20.

**Riesgos residuales (aceptados en v1)**

- **Antivirus de mail que aprieta botones:** algunos filtros abren el link en un sandbox y
  pueden apretar "Aprobar" (un click, sin confirmación salvo que exceda el saldo). Mitigación:
  queda en `audit_log` y en la pestaña de RR.HH. como "por mail"; la empresa puede apagar los
  links (`email_actions`). Si aparece en la práctica, sumar una confirmación extra.
- **Token en la query del GET:** el resolve de `/r/` es un GET de `/_serverFn/` con el token en
  `payload` (igual que `/k` y `/sign`). Antes de salir de Access, confirmar que Workers Logs /
  Logpush no guarden la URL completa (o pasar el resolve a POST).
- **Link reenviado:** quien recibe el mail reenviado puede decidir mientras el link viva (como
  B6). Ve el resumen minimizado (sin notas ni tipo de un aviso).
- **Invitación al portal reenviada a otra casilla por RR.HH.:** la invitación solo va a mails del
  legajo, pero quien tiene `records:edit` puede cambiar ese mail antes (decisión 21). Queda en el
  historial del legajo.
- **`records:edit` (decisión 21):** puede cambiar el líder o el mail laboral del jefe y así
  aprobar. Mitigaciones: historial del legajo, `audit_log` con `via`, marcas "por mail" y
  "cuenta de menos de 7 días" en la pestaña de RR.HH., y el link muere si cambia el mail laboral
  del aprobador.
- **Identidad partida:** un miembro de RR.HH. sin vínculo a su legajo y con otro mail que el
  laboral podría aprobar por override un pedido hecho desde otra cuenta de portal de su propio
  legajo; el chequeo es por legajo vinculado y mail laboral (decisión 21).
- **MFA (decisión 33):** owner/admin vinculados aprueban desde el portal sin el MFA obligatorio
  de la empresa; el override de RR.HH. sí lo exige.
- **Aviso fallido:** si `absence_assignment_notify` falla para un ítem, ese aprobador no recibe
  mail (se ve en "Por aprobar" y lo recuerda el job si la empresa escala).
- **Saldo en el portal:** la cabecera muestra el saldo del año en curso con los pendientes de
  cualquier año, y la vista previa usa el período del inicio del pedido; con pedidos del año que
  viene los dos números pueden no coincidir (no es un control: la base no calcula saldos).
