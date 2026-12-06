# B14. Autoservicio de ausencias con aprobación

**Objetivo:** que el colaborador pida sus vacaciones y licencias desde un **portal propio**, que
su líder las apruebe o rechace **en un click** (desde la app o desde el mail, con un link de un
solo uso) viendo el saldo y quién más del equipo falta esas fechas, y que RRHH audite, reasigne
o corrija todo. Incluye estados, avisos por mail, cancelación, edición, delegación cuando el
líder no está, escalación si nadie responde en N días hábiles y comprobantes. Se monta sobre las
ausencias que ya carga RRHH (B13 parte D) sin cambiar cómo se leen.

El bloque tiene dos partes que se pueden mergear por separado:

- **Parte A. Portal del colaborador:** cuenta de acceso para empleados que **no** es una
  membresía, vínculo usuario ↔ legajo, invitación desde el legajo, sesión y shell de `/portal`.
  Es la base que van a reusar otros bloques (B15, B16, B20, B21): por eso tiene migración y
  tareas propias, y el coordinador puede deduplicarla si otro bloque la planifica.
- **Parte B. Solicitudes y aprobación:** el flujo de ausencias en sí.

**Depende de:** B13 D (ausencias, tipos, saldo; hecho), B4 (cola de mails, links derivados,
cron; hecho), B3 (archivos; hecho), B9 (permisos por módulo; hecho), B10 parte D para el uso real
(ver "Dependencias"). **Rama:** `feat/b14-self-service` (partes A y B en orden; A se puede
mergear sola). **Migraciones:** prefijo asignado `20270101000000` a `20270101099999`.

Como B13, arranca con una tarea de **contrato** (T0) que fija archivos, nombres y firmas exactas
contra el código del momento. Las decisiones y el modelo de datos de abajo son los que la T0
tiene que respetar.

## Estado actual (relevado el 2026-12-05 sobre `develop` @ `64da1d7`)

### Ausencias (B13 D, hecho en #48, #54 y #58)

- **Tablas** (`supabase/migrations/20261221100100_absences.sql`): `absence_types` (clave en
  inglés para los sembrados, `paid`, `counts_against_balance`, `requires_proof`, `sort_order`,
  `archived_at`, tope 50 por empresa), `absences` (`start_on`, `end_on`, `half_day`
  `none|start|end|both`, `notes` ≤ 500, `proof_file_id` con FK compuesta que fija el comprobante
  al mismo empleado, `version`, `cancelled_at`; exclusión `absences_no_overlap` con `daterange`
  sobre las no anuladas) y `absence_balance_adjustments`. Enum `app_module` ya tiene
  `absences` y `employee_file_source` tiene `absence` (`20261221100000_absences_enums.sql`).
- **Escrituras:** `create_absence`, `update_absence` (versión optimista), `cancel_absence`,
  `attach_absence_proof` y `add_absence_balance_adjustment`, todas con
  `private.require_access(p_org, array['absences','records','payroll'], 'edit')` (ajustes:
  `absences|payroll`). Tipos: `upsert_absence_type` / `archive_absence_type` con
  `absences:edit`. Semilla `private.seed_absence_types` por trigger al crear la empresa:
  `vacation` (descuenta saldo), `sick`, `study`, `parental`, `moving`, `other`.
- **Lectura mínima:** `absences_in_range(p_org, p_from, p_to, p_department)` exige
  `calendar:view` o `absences:view` y devuelve el tipo solo con `absences:view`. Las políticas de
  `select` de las tres tablas exigen `absences:view`: quien tenga ese permiso ve **todas** las
  ausencias de la empresa, con notas.
- **Servidor:** `src/server/absences/service.ts` y `src/lib/absences.functions.ts`
  (`listAbsencesFn`, `createAbsenceFn`, `getVacationBalancesFn`, `listCalendarAbsencesFn`,
  `getAbsentPanelFn`, etc.); DTOs en `src/lib/absences/{types,schemas,queries,hooks}.ts`.
- **Saldo:** `src/lib/absences/vacation-balance.ts` es puro (LCT 150/151, días corridos, medio
  día = 0,5, ajustes) y lo alimenta `getVacationBalances` con lecturas por RLS
  (`absences:view`). **La base no calcula saldos.** `checkAgainstBalance` (PR #54) avisa en el
  diálogo de RRHH si la ausencia excede el saldo y pide confirmación: es solo de cliente, el
  servidor no bloquea.
- **Pantallas:** `src/routes/dashboard.absences.tsx` (pestañas lista y saldos),
  `src/components/absences/*` (`absence-dialog.tsx`, `record-absences.tsx` montado en
  `dashboard.records.tsx:940`, `absent-panel.tsx` en Inicio), tipos en
  `src/components/settings/absence-types-section.tsx`. i18n `src/locales/{es,en}/absences.ts`.
- **Desvíos de B13 respecto de su plan:** no existe `docs/B13-DESIGN.md` (las decisiones de
  contrato se tomaron sin T0, ver `PENDIENTES-USUARIO.md`, "B13 D"); medio día entró;
  `absences_in_range` no acepta `home:view` solo (el panel de Inicio lo combina en la app); el
  aviso de saldo excedido es de cliente; el autoservicio quedó explícitamente fuera (B13,
  decisión 18 y "Fuera de alcance").

### Acceso de empleados: no existe

- **Solo entran miembros.** `login` (`src/server/auth/actions.ts:139`) cierra la sesión y
  responde `no_access` si el usuario no tiene membresías activas; `requireSessionFn`
  (`src/lib/auth.functions.ts:113`) exige `memberships.length > 0`. Roles: `owner`, `admin`,
  `leader`, `member` (`20261204000100_auth_tenancy.sql`).
- **Lo único que usa un empleado son páginas públicas con token**: `/preboarding/$token`,
  `/s/$token` (encuestas), `/sign/$token` (firma B6) y `/k/$token` (kit del buddy). No hay
  cuenta ni sesión de empleado.
- **No hay vínculo usuario ↔ legajo.** Lo dice el propio `20261222100000_leader_alerts.sql`
  ("there is no user-employee link"): por eso B13 dejó fuera el "marcar hecho" del líder y la
  restricción del líder a su equipo.
- **Qué lee una membresía sin ningún permiso de módulo** (dato clave para la decisión 1):
  `organizations_select` (`is_member`), `memberships_select` (`is_member`: **todos los miembros
  de la empresa con su rol**), `module_permissions_select` (`is_member`: **los permisos de todos**)
  y `profiles_select` (`shares_org`: nombre de todos los miembros). Y `private.can_view_people`
  da el **padrón completo** (`employees`, áreas, sedes) con `view` en cualquier módulo de
  personas, incluido `home`.
- **La auditoría en SQL exige membresía** (dato clave para todas las RPCs del portal):
  `private.write_audit` (`20261204000100_auth_tenancy.sql:172-181`), llamada por un usuario
  autenticado que no es `service_role`, lanza `42501 'not a member of organization'` si
  `private.is_member(org)` es falso. Una cuenta de portal sin membresía que llame a cualquier RPC
  que audite (pedir, retirar, decidir, delegar) haría fallar la transacción entera. Lo resuelve la
  decisión 31.
- **`private.require_access` también lanza `42501`** sin membresía: las RPCs que puede llamar una
  cuenta de portal usan `private.can_access(...)` (booleano) para la rama de RRHH y nunca
  `require_access` antes de mirar el vínculo.
- **Sin protección contra ciclos de jefatura:** `private.check_manager`
  (`20261205000000_people.sql:398`) solo impide ser jefe de uno mismo; A jefe de B y B jefe de A
  es posible. Etapas de `employee_stage`: `upcoming_hire`, `onboarding`, `active`, `offboarding`,
  `exited`.
- **Sesión** (`src/server/auth/session.ts`): `Session` tiene `user`, `profile`, `memberships`,
  `activeOrganizationId` y `accessToken`; la cookie `huma-org` se revalida contra las membresías
  y se **reescribe** si no coincide. `requireModule` (`src/server/people/context.ts`) arma
  `PeopleContext` desde la membresía activa.
- **Invitaciones de miembros:** `create_invitation` (`20261211000000_email.sql`) + aceptación en
  `acceptInvitation` (`src/server/auth/actions.ts:321`): reclamo atómico, `createUser` o
  verificación de la contraseña si la cuenta ya existe, inserción de la membresía, compensación
  si algo falla, auditoría e inicio de sesión. Es el patrón a copiar.

### Mails, links y cron (B4)

- `email_outbox` con `idempotency_key unique`, `recipient_type` (`employee`, `member`,
  `invitee`, `system`), `params` ≤ 4 KB (solo ids), y `link_table` / `link_id` /
  `link_purpose` con dos `check` que se redefinen en cada bloque. Último:
  `20261222000100_buddy.sql`, con `invitations`, `preboarding_links`, `survey_invitations`,
  `signature_links`, `onboarding_buddy_links` y `invitation`, `preboarding`, `survey`,
  `signature`, `buddy_kit`.
- **Links derivados** (`src/server/links/index.ts`): el token es
  `base64url(HMAC(LINK_SIGNING_SECRET, "<purpose>:<nonce>"))`; la base guarda `token_nonce` y
  `sha256(token)`. El **servidor de la app genera** el nonce y el hash y se los pasa a la RPC (ver `assign_onboarding_buddy`). El worker
  (`src/server/email/worker.ts`, `LINK_PURPOSES` y `linkUrlFor`) vuelve a derivar el token al
  mandar, si `email_render_context` devuelve el link vivo. `email_render_context` se redefine
  **con el cuerpo entero** en cada bloque (último: `20261222000100_buddy.sql`).
- Encolar: `private.email_enqueue` (cuota 500/día UTC por empresa y 20/día por destinatario,
  contados por dirección **o** por persona; con `p_enforce_quota` lanza
  `email_quota_exceeded`, código `P0001`) y `private.email_enqueue_auto` (si pasa la cuota, guarda la fila
  `suppressed` / `quota` y **no revierte** la operación). **`email_enqueue_auto` no recibe
  `link_table` / `link_id` / `link_purpose`** (`20261211000000_email.sql:305`): un mail con link
  se encola con `email_enqueue` (link y `p_enforce_quota = true`) dentro de un bloque que
  captura `sqlstate 'P0001'` y guarda la fila `suppressed` / `quota`, como los recordatorios de
  firma (`20261222000100_buddy.sql:978-984`). `private.employee_mail(org, id, personal_first)`
  (el personal sale de `employee_personal.personal_email`).
- Worker: `src/server/email/context.ts` valida `kind` como `z.string()` (no enumera kinds);
  `src/server/email/render.ts` tiene un `switch (ctx.kind)`; `src/server/email/queue.ts`
  (`renderContext`) suma variables extra con una RPC aparte cuando el contexto lo pide (patrón
  de `leader_alert_render_vars` + `src/server/email/leader-alert-render.ts`).
- Notificaciones en la app: `org_notifications` (kind enum `preboarding_submitted`,
  `document_signed`, `document_declined`) con política `can_access(org, module, 'view')`: son
  **por módulo**, no por persona.
- Cron por minuto (`src/server/cron/jobs.ts`): `email.automations`, `leader_alerts.run`,
  `surveys.tick`, `email.drain`, etc. Los jobs que encolan van **antes** de `email.drain`.
- Rate limit en Postgres: `private.rate_limit_hit(bucket, max, window_s)` y
  `private.pb_ip_bucket(prefix, ip)` (patrón de `buddy_kit_resolve`).

### Otros

- **Feriados:** no están en la base (lo dice `vacation-balance.ts`); llegan con B17.
- **Cobro:** por empleado activo (`src/lib/plans.ts`, B7), no por membresía: una cuenta de portal
  no cambia lo que se cobra.
- **Cloudflare Access:** staging y producción están detrás de Access (B10). La regla vigente es
  **no** abrir bypass para páginas públicas: todas las server functions comparten `/_serverFn/` y
  quedarían expuestas (`B3-cierre.md`, T6; `B4-mail.md`; `PENDIENTES-USUARIO.md`, paso 5: "No
  abras `/_serverFn/`"). Por eso el preboarding, las encuestas y la firma hoy solo los usa quien
  pasa Access, hasta que B10 D (paso 7) saque Access de producción (staging lo conserva). La nota
  de B6 en `PENDIENTES-USUARIO.md` pide sumar `/sign/*` a la política de Access "igual que `/s` y
  `/preboarding`", es decir, **protegida** por Access, no con bypass: no choca con la regla.
- **Headers de páginas con token:** `src/security-headers.ts` manda `Referrer-Policy:
no-referrer` solo a las rutas de `TOKEN_PATH` (`/preboarding`, `/s`, `/sign`, `/k`, `/auth`).
  `/auth/accept-portal` ya queda cubierta; `/r/` no (lo suma la T6).
- **Exportar y borrar empresas** (B10 B): `scripts/org-lifecycle.test.ts` falla si una tabla
  nueva de `public` no está en `EXPORT_TABLES` o `EXCLUDED_TABLES` de `scripts/org-lifecycle.ts`
  (las tablas de links con hash y nonce van excluidas). `orphanUsers` y `admin:delete-org
--delete-orphan-users` solo miran membresías: un usuario solo de portal quedaría vivo en Auth
  después de borrar la empresa.
- **Columnas con secretos:** el patrón nuevo no expone `token_hash` ni `token_nonce` por
  `select` (tablas de links sin política, como `onboarding_buddy_links`, o grants por columna
  como en `20261205000000_people.sql:1275`). `invitations` (B1) todavía los deja ver
  a owner/admin: no copiar eso.
- **Orden de migraciones:** el deploy corre `supabase db push --include-all`
  (`.github/workflows/deploy.yml:53`): en staging las migraciones se aplican en **orden de
  merge**, pero `db reset` (local y CI) las aplica en **orden de timestamp**. El rango de B14
  (`20270101…`) es el **primero** de los bloques nuevos: si B15 a B22 se mergean antes y
  redefinen algo que B14 también redefine (los checks del outbox en B20; `upsert_absence_type`
  en B17; ningún otro plan redefine `email_render_context`), la versión de B14 correría
  **antes** en `db reset` y la pisaría la otra, y en staging pasaría al revés. Ver la regla en
  "Modelo de datos" y la regla general en `docs/plan/README.md` ("Migraciones entre bloques").
- **Factibilidad (proveedores, todo verificar):**
  - Cloudflare Workers Free: 10 ms de CPU y 50 subrequests por invocación; Paid: 30 s de CPU por
    defecto y mucho más margen (`B15-recibos-firma-masiva.md:103`; Workers Paid sigue pendiente
    y B10 lo marca como necesario para el cron). El cron de B14 y la invitación masiva se
    diseñan con pocas llamadas a la base (decisiones 2 y 19).
  - Resend en plan gratis: 3.000 mails por mes y **100 por día para toda la plataforma**
    (`PENDIENTES-USUARIO.md:82`); el SMTP de Supabase Auth ("olvidé mi contraseña") también sale
    por Resend. Una invitación masiva de 200 personas no sale en el día con ese plan.
  - Supabase Auth: cada cuenta de portal es un usuario activo mensual más (cupo según el plan de
    Supabase: verificar) y los mails de recuperación tienen límite propio por hora (verificar
    en el panel).
- **Recuperar contraseña:** `requestPasswordReset` y `resetPassword`
  (`src/server/auth/actions.ts:178-256`) no miran membresías, así que ya sirven para una cuenta
  sin membresía; después del reseteo, `auth.reset-password.tsx` navega a `/dashboard`.
- **Auditoría del login y logout:** `writeAudit` usa `session.activeOrganizationId`, que para una
  cuenta sin membresía es null.

## Decisiones (vinculantes para el contrato)

### A. Portal del colaborador

1. **Cuenta de portal separada de la membresía.** Un empleado entra con un usuario de Supabase
   Auth vinculado a su legajo por la tabla nueva `employee_accounts`, **sin membresía**. Así
   ninguna política existente lo deja ver nada (todas exigen membresía) y todo lo que ve el
   portal pasa por RPCs `security definer` atadas a `auth.uid()` → `employee_accounts` →
   `employee_id`. Alternativas descartadas:
   - _Rol `member` sin módulos:_ ve la lista de miembros, sus roles, sus permisos y sus nombres
     (políticas citadas arriba), y un admin podría darle un módulo por error y abrirle el padrón.
   - _Rol nuevo `employee` en `member_role`:_ obliga a revisar cada política con `is_member` y
     `shares_org`, la pantalla de usuarios, las invitaciones y el MFA, y mezcla cientos de
     empleados con el staff en Administración.
   - _Portal solo con link mágico sin cuenta:_ no hay sesión, los links se reenvían y cada acción
     necesita un link nuevo. El ingreso sin contraseña es tema de B21 y se suma sobre esta cuenta.
2. **Alta por invitación de RRHH** (`records:edit`) desde el legajo, de a uno o masiva (hasta 200
   por vez, solo empleados no `exited` con mail). Mail con link derivado (purpose
   `portal_invite`, vence a los 14 días) a `/auth/accept-portal?token=…`. Mail por defecto: el
   laboral; si no hay, el personal. **Solo se puede elegir uno de los mails del legajo** (laboral
   o personal): el campo no acepta un mail libre. Para usar otro, RRHH edita el legajo, que queda
   en el historial (así nadie con `records:edit` se crea en silencio una cuenta a su nombre para
   el legajo de otro, ver decisión 21). La aceptación copia
   `acceptInvitation`: nombre, apellido y contraseña (mínimo 8); si el mail ya tiene cuenta (por
   ejemplo, es miembro), pide **esa** contraseña y vincula. Una invitación nueva para el mismo
   empleado revoca la pendiente.
   - **Reenvíos:** como mucho 5 envíos por invitación (`send_count`); después, una nueva.
   - **Cuota de mails:** las invitaciones usan `email_enqueue` con cuota (como
     `create_invitation`). Antes de crear nada, la RPC masiva compara la cantidad de ítems con lo
     que queda de la cuota diaria de la empresa **menos una reserva de 100** para los mails
     automáticos del día (avisos de ausencias, alertas); si no alcanza, rechaza todo el lote con
     `email_quota_exceeded` y devuelve cuántas se pueden mandar hoy. Nunca deja un lote a medias.
   - **Proveedor:** con Resend gratis (100 por día para toda la plataforma, verificar) una
     invitación masiva grande no sale en el día: la pantalla lo advierte arriba de 50 ítems y el
     plan pago de Resend queda como "Decisión tuya".
3. **Miembros que también son colaboradores** (líderes y RRHH con usuario): owner/admin los
   vincula a su legajo desde Administración. La pantalla **sugiere** el legajo cuyo mail laboral
   coincide con el mail de la cuenta, pero nunca vincula sola. Sin vínculo, un miembro no puede
   pedir ausencias propias ni aprobar desde el portal.
4. **Ruta `/portal`**, separada de `/dashboard`, pensada primero para el celular. Cookie propia
   `huma-portal-org` (mismos atributos que `huma-org`) para no pelear con la reescritura de
   `huma-org` que hace la sesión. `login` acepta usuarios con cuentas de portal y, si no tienen
   membresías, los manda a `/portal`. `/dashboard` redirige a `/portal` a quien solo tiene
   cuentas de portal. El menú del dashboard muestra "Mi portal" al miembro vinculado.
5. **El acceso se corta solo** cuando el legajo pasa a `exited`, cuando RRHH revoca la cuenta o
   cuando se desvincula al miembro. No se borra el usuario de Auth en ese momento (puede ser
   miembro de otra empresa); `private.current_employee` simplemente deja de devolverlo. También
   deja de devolverlo el día siguiente a la `exit_date` de un `offboarding` que RRHH todavía no
   cerró con `complete_offboarding`.
   - **Al pasar a `exited`** un trigger de B14 sobre `employees` (`after update of stage`, sin
     redefinir las RPCs de B2) pone `revoked_at` en las cuentas vivas del legajo y revoca sus
     invitaciones pendientes, con auditoría `employee_account.revoked` (`reason: 'exited'`). Así
     un reingreso sobre el mismo legajo no revive la cuenta vieja y el índice único por
     `(organization_id, user_id)` no bloquea vincular al usuario con un legajo nuevo.
   - **Usuarios huérfanos (Ley 25.326, art. 4 inc. 7: los datos se destruyen cuando dejan de ser
     necesarios):** `admin:delete-org --delete-orphan-users` también borra los usuarios cuyo único
     vínculo era una cuenta de portal de esa empresa (T1). Borrar automáticamente, a los 90 días,
     al usuario solo de portal que quedó sin cuentas vivas ni membresías es una "Decisión tuya"
     (por defecto: sí, con un job diario de la T3).
6. **Sin MFA obligatorio** para cuentas de portal en v1: el portal muestra datos propios y, al
   líder, nombres y fechas de su equipo. Si el usuario tiene un factor TOTP, el flujo de MFA
   existente se lo pide igual. Passkeys: B21.

### B. Solicitudes

7. **Tabla propia `absence_requests`** para el flujo, separada de `absences`. Al aprobar se crea la
   fila en `absences` con `request_id` (nuevo, `unique`). Calendario, Inicio, saldos, analytics y
   los tests de B13 siguen leyendo `absences` sin cambios: una solicitud pendiente no es una
   ausencia.
8. **Modo de autoservicio por tipo** (columna nueva `absence_types.self_service`):
   - `hr_only`: no aparece en el portal (por defecto para tipos propios).
   - `request`: requiere aprobación.
   - `notice`: **aviso**, se registra al instante sin aprobación (la enfermedad: el trabajador
     avisa en la primera jornada, no pide permiso; LCT art. 209, reemplazado por la Ley 27.802,
     art. 44; **verificar**).

   Semilla para empresas existentes y nuevas: `vacation`, `study`, `moving`, `other` → `request`;
   `sick`, `parental` → `notice`. **Constraint:** un tipo `notice` no puede tener
   `counts_against_balance` (así nada que descuente saldo entra sin una persona que lo mire).
   - La actualización de la semilla es **condicional**: un tipo sembrado al que la empresa le
     activó `counts_against_balance` (hoy `upsert_absence_type` lo permite) **no** pasa a
     `notice` y queda `hr_only`; así la migración no viola el check con datos reales.
   - `upsert_absence_type` rechaza la combinación `notice` + `counts_against_balance` con
     `22023` (no con la violación cruda del check).
   - Columna nueva `min_notice_days` (0 a 365, por defecto 0): anticipación mínima, solo para
     `request`, se valida en la base contra `private.org_today`.
   - Columna nueva `min_request_days` (0 a 60, por defecto 0 = sin mínimo, admite medio día):
     **mínimo de días por pedido que configura la empresa** para cada tipo (por ejemplo, 7 días
     para vacaciones). Pedido del usuario del 2026-12-05.
     - Los días se cuentan con la misma regla que el saldo (`countAbsenceDays`: corridos, medio
       día = 0,5; con B17, la regla del tipo o del convenio).
     - **Portal (`request`): bloquea.** `submit_absence_request` y `update_absence_request`
       rechazan un pedido más corto con `below_min_days` (`P0001`). El formulario del portal lo
       muestra antes de enviar: "El mínimo para este tipo es N días".
     - **Excepción del resto del saldo:** si al colaborador le quedan menos días disponibles
       que el mínimo, el portal no puede bloquearlo para siempre. Como la base no calcula
       saldos (B13 decisión 23), la base bloquea igual y el portal muestra "Te quedan X días,
       menos que el mínimo: pedíselos a RRHH", con el mail de RRHH si está configurado. RRHH
       los carga desde el módulo.
     - **RRHH (`create_absence` y `update_absence` de B13): avisa sin bloquear.** El diálogo
       "Cargar ausencia" muestra el aviso en el formulario y pide confirmación al guardar,
       igual que el aviso de saldo de #54 (los dos avisos van en el mismo popup si aplican).
     - **Aprobador:** ve el aviso si el pedido es más corto que el mínimo. Solo puede pasar por
       un `update_absence_request` hecho antes de que se subiera el mínimo; aprobar no se
       bloquea.
     - `notice` no lo usa: un aviso de enfermedad no tiene mínimo. `upsert_absence_type`
       rechaza `min_request_days > 0` en tipos `notice` con `22023`.
     - Cambiar el mínimo no toca pedidos ya enviados ni ausencias cargadas.

   **Fechas permitidas:** una `request` no puede empezar antes de hoy (`private.org_today`) más
   `min_notice_days`; un `notice` puede empezar hasta **7 días antes** de hoy (el aviso de
   enfermedad suele llegar el mismo día o después) y hasta 366 días adelante. Un `notice` que se
   pisa con una ausencia aprobada (por ejemplo, enfermedad durante las vacaciones, que la ley trata
   como interrupción: art. 154 nuevo remite al art. 208; **verificar**) se rechaza con
   `absence_overlap` y el portal le dice que avise a RRHH, que ajusta las dos ausencias a mano.
   Un `notice` que se pisa con una solicitud **propia** `pending` se rechaza con
   `request_overlap` ("retirá primero tu pedido pendiente"), igual que `create_absence`
   (decisión 14).

   **Etapa y fechas del legajo:** pedir o avisar exige que el legajo esté en `onboarding`,
   `active` u `offboarding` (un `upcoming_hire` puede tener cuenta pero no pedir), `start_on >= hire_date`
   y, si hay `exit_date`, `end_on <= exit_date`. Si no, `22023`.

9. **Estados:** `pending` → `approved` | `rejected` | `withdrawn` (lo retira el colaborador) |
   `cancelled` (lo anula RRHH antes de decidir, con `hr_cancel_absence_request`, o el sistema
   cuando el solicitante pasa a `exited`, decisión 23); `approved` → `cancelled`. Un aviso
   (`kind = 'notice'`) nace `approved` con `decision_via = 'auto'`. `decided_at` queda fijo
   desde que se aprueba o rechaza (una aprobada que después se anula lo conserva) y es null en
   `pending`, `withdrawn` y en una `cancelled` que nunca se decidió.
10. **Edición:** el colaborador edita solo `pending` (versión optimista). Editar termina la
    asignación vigente (sus links mueren) y crea una nueva al mismo aprobador, con mail nuevo. Una
    aprobada no se edita desde el portal: se cancela (decisión 11) y se pide de nuevo. RRHH sigue
    editando la ausencia aprobada en el módulo con `update_absence`; la solicitud conserva lo que
    se pidió.
11. **Cancelar una aprobada:** el colaborador puede si todavía no empezó (el inicio es posterior
    a `private.org_today`) y la empresa lo permite (`employee_cancel_approved`, por defecto sí).
    Se anulan la solicitud y la ausencia, y se avisa por mail al aprobador. Si ya empezó, solo RRHH (con
    `cancel_absence`, que ahora también cierra la solicitud).
12. **Saldo en el portal:** derecho, usado, **pendiente** (días de solicitudes `pending` de tipos
    que descuentan) y disponible = saldo − pendiente. Se calcula con la misma
    `vacationBalance` de B13, alimentada por una RPC nueva (`vacation_balance_inputs`) porque la
    cuenta de portal y el líder no tienen `absences:view`. Con `allow_negative_balance = false`
    (por defecto) el portal no deja pedir más que lo disponible. **Es una regla de la app, no de
    la base** (la base no calcula saldos, B13 decisión 23): quien llame a la RPC directo con su
    token puede saltearla, y por eso el control real es la aprobación (un tipo que descuenta
    nunca es `notice`, decisión 8). El aprobador ve el exceso en rojo y confirma, igual que el
    diálogo de RRHH de #54.
13. **Avisos de reglas de vacaciones** (`src/lib/absences/vacation-rules.ts`, puro y testeado; no
    bloquean; se apagan con `vacation_warnings`), para tipos `vacation`:
    - fuera del período 1/10 al 30/4 (LCT art. 154, texto de la Ley 27.802: se puede pactar
      fuera; la aprobación es ese acuerdo; **verificar**);
    - tramo de menos de 7 días corridos (art. 154 nuevo: el fraccionamiento acordado no puede
      tener tramos menores a 7 días; **verificar**). Si el tipo tiene `min_request_days >= 7`,
      este aviso no se muestra porque el mínimo ya lo bloquea (decisión 8);
    - inicio que no cae lunes (art. 151; "o el siguiente hábil si fuese feriado" recién con B17);
    - para el aprobador: inicio en menos de 30 días (aviso escrito del art. 154 según Ley 27.802,
      antes 45; **verificar**).
14. **Superposición:** no puede haber dos `pending` del mismo empleado que se pisen (exclusión con
    `daterange` `where status = 'pending'`), ni una `pending` sobre una ausencia activa (se chequea
    al enviar, con `private.lock_employee`). `create_absence` y `update_absence` (RRHH) pasan a
    rechazar una ausencia encima de una solicitud pendiente (`request_overlap`): primero se decide
    la solicitud. Si al aprobar choca con una ausencia cargada mientras tanto, la aprobación
    falla con `absence_overlap` y la solicitud queda pendiente.

### C. Aprobación

15. **Aprobador = jefe directo** (`employees.manager_id`) al momento de enviar, guardado en una
    **asignación** (`absence_request_assignments`, una vigente por solicitud, con historial). La
    solicitud no se re-rutea sola si después cambia el jefe (RRHH puede reasignar). Sí se
    re-rutea sola si el aprobador deja de ser **alcanzable** (pasa a `exited`, se le revoca la
    cuenta y no tiene mail laboral): lo hace el job de la decisión 23, aunque la empresa tenga
    `escalation_days = 0`, para que ninguna asignación quede colgada para siempre.
16. **Ruteo** (`private.absence_route_approver`, nunca devuelve al propio solicitante):
    1. sin jefe, o jefe `exited` → cola de RRHH (`no_approver`);
    2. jefe con delegación vigente hoy → el delegado, "en nombre de" el jefe (`delegation`);
    3. jefe con una ausencia aprobada que cubre hoy y sin delegación → el jefe del jefe
       (`approver_absent`);
    4. si no → el jefe (`manager`).

    Un aprobador **alcanzable** tiene mail laboral o una cuenta vinculada viva (y se le puede
    avisar por mail en los dos casos, decisión 27); si no lo es, se pasa al siguiente nivel y, al
    final, a RRHH.

    **Tope y ciclos:** la base no impide ciclos de jefatura (`check_manager` solo bloquea la
    autorreferencia). La función recorre como mucho **5 niveles** con un arreglo de visitados;
    si vuelve a un empleado ya visitado, llega al solicitante o pasa el tope, devuelve la cola
    de RRHH (`no_approver`). Lo mismo vale para la escalación.

17. **Cola de RRHH:** asignación con `approver_employee_id = null`. La **ven** quienes tienen
    `absences:view` (es lo que piden las políticas de `absence_requests` y de `org_notifications`
    del módulo) y la **deciden** quienes además escriben ausencias (`absences:edit`,
    `records:edit` o `payroll:edit`, como B13 decisión 17). Un RRHH con `records:edit` y sin
    `absences:view` puede decidir por RPC pero no ve la lista: el preset "RRHH"
    (`src/lib/admin/permission-presets.ts`) ya trae `absences:edit`. La cola nunca escala ni manda recordatorios.
    Aviso: notificación de módulo (`org_notifications`, módulo `absences`, kind nuevo
    `absence_request_hr`) y, si la empresa la configura, mail a **una casilla única**
    (`absence_request_settings.hr_email`, `recipient_type = 'system'`) **sin link de acción**
    (una casilla compartida no es una identidad). Ese mail es de mejor esfuerzo: la cuota de 20
    por día por destinatario de B4 lo corta en una empresa sin organigrama (todo va a la cola);
    el canal confiable es la notificación en la app.
18. **Un click, dos caminos:**
    - _En la app:_ el aprobador con cuenta vinculada (miembro o cuenta de portal) decide desde
      `/portal/team` viendo saldo, avisos y equipo.
    - _Desde el mail:_ link de un solo uso por asignación a `/r/$token`. La página muestra el
      resumen y dos botones. **Un GET nunca cambia nada** (los antivirus de mail abren los links);
      la decisión es un POST. El link muere al decidir (por cualquier vía), al cambiar la
      asignación, al editar o retirar la solicitud, a los 7 días o cuando la solicitud deja de
      estar pendiente. La empresa puede apagar los links por mail (`email_actions`); el mail queda
      con un botón a `/portal/team`.
    - _Minimización en `/r/$token`_ (página sin sesión: el link se puede reenviar): muestra
      nombre, puesto, tipo (solo `request`), fechas, días, saldo con pendientes y avisos. **No**
      muestra las notas del colaborador ("tiene notas: sí, miralas en HUMA") y del equipo solo
      los que se pisan con las fechas pedidas (sin el ±7), como mucho 10 nombres con fechas y
      sin tipo. El contexto completo de la decisión 24 queda para `/portal/team`, con sesión.
19. **Los links de acción los emite solo el servidor con service role.** Si la RPC del
    colaborador aceptara `token_hash`, el propio solicitante podría inventar un token, mandar su
    hash y aprobarse con `/r/<token>`. Flujo: la base crea la asignación (`notified_at = null`);
    después el servidor de la app (justo tras enviar) o el cron (cada minuto, para escalaciones y
    llamadas directas a la RPC) genera nonce y hash con `newDerivedLink("absence_action")` y llama
    `absence_assignment_notify` (solo `service_role`), que guarda el link y encola el mail en la
    misma transacción.
    - **Lote:** `absence_assignment_notify` recibe un arreglo de 1 a 50 ítems
      (`assignmentId`, `tokenHash`, `tokenNonce`) y procesa cada ítem por separado. El cron hace **dos** llamadas
      por tick (pedir ids y notificar el lote), no una por asignación: con Workers Free el límite
      es de 50 subrequests por invocación y el tick ya manda mails (verificar).
    - **Carrera app / cron:** cada ítem bloquea la asignación (`for update`), y si ya tiene
      `notified_at` o un link, no hace nada (`already_notified`); el token que generó el perdedor
      se descarta sin haber viajado.
20. **Rechazo con comentario obligatorio** (1 a 500 caracteres); aprobación con comentario
    opcional. El colaborador recibe un mail con la decisión y el comentario.
21. **Override de RRHH:** aprueba, rechaza, reasigna o cancela cualquier solicitud;
    `decision_via = 'hr_override'` en la solicitud y en `audit_log`. **Nadie aprueba lo propio**,
    ni con override: se rechaza si `private.current_employee(org)` es el solicitante **o** si el
    mail de la cuenta (`auth.users.email`) es el mail laboral del solicitante.
    - **Riesgo residual (documentar, como en B6):** quien tiene `records:edit` controla los mails
      de los legajos y las invitaciones. Puede cambiar el mail laboral del legajo de su jefe a una
      casilla propia y aprobar desde el link, o invitar ese legajo al portal con ese mail y
      aprobar desde la app; ningún chequeo de identidad lo detecta. Mitigaciones de v1: la
      invitación solo va a mails del legajo (decisión 2), todo cambio de mail queda en el
      historial, la decisión queda en `audit_log` con `via` y la pestaña de RRHH marca las
      aprobaciones "por mail" y las hechas por una cuenta creada hace menos de 7 días.
22. **Delegación:** el líder (desde el portal) o RRHH define "mientras no estoy, aprueba X" con
    fechas (máximo 180 días; una vigente por líder, exclusión con `daterange`). El delegado tiene
    que ser un empleado activo y alcanzable, distinto del líder. Se aplica al rutear solicitudes
    nuevas y escalaciones; las asignaciones ya hechas no se mueven solas.
23. **Escalación:** si nadie decide en `escalation_days` **días hábiles** (por defecto 3; 0 =
    nunca), el cron reasigna al jefe del aprobador (`escalation`); después de 2 escalaciones, a
    RRHH. Un **recordatorio** al aprobador un día hábil antes de escalar (solo si
    `escalation_days ≥ 2`). Las asignaciones de la cola de RRHH no escalan ni tienen recordatorio
    (decisión 17). Días hábiles = lunes a viernes en la zona horaria de la empresa
    (`private.add_business_days(p_org, …)`); los feriados entran con B17 (ver "Dependencias").
    - **Limpieza en el mismo job** (corre para toda empresa con fila de settings, aunque
      `enabled = false` o `escalation_days = 0`): una asignación vigente cuyo aprobador dejó de
      ser alcanzable se re-rutea al siguiente nivel (`reason = 'escalation'`, sin contar para el
      tope de 2); una solicitud `pending` cuyo solicitante pasó a `exited` queda `cancelled`
      (`decision_via = 'auto'`, sin mail).
    - **Concurrencia:** dos ticks a la vez no duplican nada: el job toma las asignaciones con
      `for update skip locked` y la escalación es idempotente por `(assignment, nivel)`.
24. **Qué ve el aprobador:** nombre, puesto, tipo (solo si es `request`; en `notice` ve
    "Ausencia"), fechas, días, medio día, notas del colaborador, saldo con pendientes, avisos de la
    decisión 13 y **quién más de su equipo** (reportes directos del aprobador y compañeros del
    solicitante) está ausente o tiene pendientes en el rango ±7 días: nombres y fechas, sin tipo.
    **Nunca el comprobante**: solo "adjuntó comprobante: sí/no".

### D. Comprobantes y datos de salud

25. **Comprobante desde el portal:** archivo por la capa de B3 al legajo (`source = 'absence'`,
    carpeta `leave`), descarga solo con `records:view`, igual que hoy. Queda detrás del interruptor
    `portal_proofs` (apagado por defecto) hasta que esté el texto legal sobre comprobantes médicos
    (decisión pendiente de B13). Con la Ley 27.802, el certificado médico tiene que traer
    diagnóstico y firma digital (art. 210 nuevo; **verificar**): es dato sensible (Ley 25.326). El
    colaborador ve que lo subió (nombre y fecha), pero no lo descarga en v1.
26. **Notas:** máximo 500, con el aviso "no escribas diagnósticos ni datos de salud", como en B13.
    Nunca van a `audit_log`, a los mails ni a los logs. Las ven el aprobador vigente (en la app,
    no en `/r/$token`, decisión 18) y RRHH.

### E. Notificaciones

27. **Una cuota llena nunca revierte un envío ni una decisión**, con claves idempotentes. Los
    mails **sin link** usan `email_enqueue_auto`; `absence_request_pending` con link de acción
    usa `email_enqueue` con los tres campos de link y `p_enforce_quota = true`, dentro de
    `begin ... exception when sqlstate 'P0001'`, que guarda la fila `suppressed` / `quota`
    (patrón de `20261222000100_buddy.sql:978-984`), porque `email_enqueue_auto` no recibe link.
    La invitación al portal (`portal_invitation`, también con link) es la excepción: la manda
    una persona de RRHH, así que usa `email_enqueue` con cuota **sin** capturar y falla con
    `email_quota_exceeded` (decisión 2), como `create_invitation`.

    | Mail (kind nuevo)          | A quién                                                                             | Clave                               |
    | -------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------- |
    | `portal_invitation`        | mail de la invitación                                                               | `portal:invite:<invitation>:<n>`    |
    | `absence_request_pending`  | aprobador (mail laboral, con link; o mail de su cuenta, sin link) o casilla de RRHH | `absreq:assigned:<assignment>`      |
    | `absence_request_reminder` | aprobador (mismas reglas que el anterior)                                           | `absreq:reminder:<assignment>`      |
    | `absence_request_decided`  | colaborador (`employee_mail(org,id,false)`)                                         | `absreq:decided:<request>:<status>` |
    | `absence_notice`           | jefe directo (informativo, sin link, **sin tipo**)                                  | `absreq:notice:<request>`           |
    | `absence_cancelled`        | aprobador que había aprobado (tipo solo si es `request`)                            | `absreq:cancelled:<request>`        |
    - El **link de acción** va **solo** al mail laboral del aprobador (como las alertas de B13,
      decisión 12): un link que aprueba no va a un mail personal. Si el aprobador no tiene mail
      laboral pero sí una cuenta viva, recibe el mismo mail **sin link** en el mail de su cuenta
      (`auth.users.email`, `recipient_type = 'employee'`), con un botón a `/portal/team`. Así
      "alcanzable" (decisión 16) siempre significa "se le puede avisar".
    - **Datos de salud:** `absence_notice` y cualquier mail sobre un `notice` dicen "Ausencia"
      (nunca el tipo) en el asunto y en el cuerpo; ningún mail lleva notas
      (`absence_request_render_vars` no las devuelve).
    - **Cuota por destinatario (20/día de B4):** un líder con muchos reportes en temporada alta
      puede quedar sin mails del día (`suppressed` / `quota`); el contador "Por aprobar" del
      portal es el respaldo.

28. **Sin bandeja de notificaciones nueva para colaboradores** en v1: el portal muestra el estado y
    un contador "Por aprobar" en el menú del aprobador. RRHH usa `org_notifications` (módulo
    `absences`): `absence_request_hr` (llegó a la cola) y `absence_notice` (aviso de ausencia, con
    el tipo: solo lo ve `absences:view`).

### F. Configuración y permisos

29. **`absence_request_settings`**, una fila por empresa; **sin fila = autoservicio apagado** (el
    portal muestra el saldo pero no deja pedir). Edita quien tiene `absences:edit`. Campos:
    `enabled`, `escalation_days`, `email_actions`, `allow_negative_balance`, `vacation_warnings`,
    `employee_cancel_approved`, `portal_proofs`, `hr_email`.
30. **Sin módulo nuevo.** RRHH usa `absences` (ver y decidir) más los escritores de B13. El líder
    aprueba por la relación de jefatura y la asignación, **no** por `absences:edit`: darle ese
    permiso a un líder le abre todas las ausencias de la empresa con notas.

### G. Auditoría y abuso (agregado en la revisión)

31. **Auditoría de cuentas de portal.** B14 **no** redefine `private.write_audit` (la usan todas
    las RPCs: aflojarla es de alto riesgo). Suma `private.write_portal_audit`, con los mismos
    parámetros que `write_audit` salvo el actor: mismo `insert` en `audit_log` con
    `actor_user_id = auth.uid()`, y exige que el que llama tenga cuenta viva en `p_org`
    (`private.current_employee(p_org) is not null`) o membresía activa; si no, `42501`. Sin
    `grant` a nadie: solo la llaman las RPCs `security definer` de B14. Toda RPC que pueda llamar
    una cuenta de portal audita con esta función; las de solo RRHH o solo `service_role` siguen
    con `write_audit`.
32. **Límites contra abuso** (`private.rate_limit_hit`, por usuario o empleado, no por IP):
    - `submit_absence_request` y `update_absence_request`: 30 por hora por empleado, y como mucho
      **20 solicitudes `pending`** a la vez por empleado (`P0001 'too_many_pending'`). Pasar el
      rate limit da `P0001 'rate_limited'`. Cada envío crea una asignación y un mail.
    - `portal_delegate_candidates`: 60 búsquedas por hora por usuario (si no, el buscador sirve
      para bajar el padrón entero de a dos letras).
    - `set_absence_delegation`: 20 por día por delegador.
    - Las páginas públicas (`portal_invitation_preview`, `absence_action_resolve` y
      `absence_action_decide`) limitan por IP y por link, como `buddy_kit_resolve`.
33. **MFA de owner/admin vinculados:** las RPCs del portal no pasan por `can_access`, así que no
    exigen el MFA obligatorio de la empresa. Aceptado en v1 (el portal solo muestra datos propios
    y del equipo); para aprobar como `hr_override` sí rige `can_access` y su MFA.

## Modelo de datos (borrador para la T0)

Cuatro migraciones (los valores de enum van separados de quien los usa):

| Archivo                                     | Contenido                                            |
| ------------------------------------------- | ---------------------------------------------------- |
| `20270101000000_employee_portal_enums.sql`  | `email_kind` + `portal_invitation`                   |
| `20270101000100_employee_portal.sql`        | Parte A completa                                     |
| `20270101000200_absence_requests_enums.sql` | `email_kind` y `org_notification_kind` de la parte B |
| `20270101000300_absence_requests.sql`       | Parte B completa                                     |

Todas las tablas con `organization_id` (FK con `on delete cascade`), FKs compuestas, `enable` +
`force row level security`, solo políticas de `select`, triggers de `updated_at` y de "no
cambiar de organización" como en B13.

**Regla de orden (vinculante, igual que B20 y B21):** si al ejecutar ya hay en `main`
migraciones con timestamp **posterior** a `20270101099999` que redefinen algo que B14 también
redefine (`email_render_context`, los dos checks del outbox, `create_absence`, `update_absence`,
`cancel_absence`, `upsert_absence_type`, `private.seed_absence_types`), la redefinición de B14
**no** puede ir en su rango: en `db reset` correría antes y la pisaría la otra, y en staging
(`db push --include-all`, orden de merge) pasaría al revés. La T0 lo detecta y el coordinador
mueve el bloque (o solo las redefiniciones) a un timestamp posterior a todo lo de `main`,
manteniendo el orden, y lo anota en `docs/B14-DESIGN.md`. Además, toda RPC de B14 que llame a una
función de otro bloque con timestamp posterior (por ejemplo `private.coverage_blocking_blackouts`
de B18) es `language plpgsql`, que resuelve la llamada al ejecutar y no al crear.

```text
-- ===== Parte A: enums (migración aparte) =====
alter type public.email_kind add value if not exists 'portal_invitation';

-- ===== Parte A: tablas =====
create type public.employee_account_origin as enum ('portal_invitation', 'member_link');

employee_accounts      id, organization_id, employee_id, user_id (auth.users, on delete cascade),
                       origin employee_account_origin, created_by, created_at,
                       revoked_at, revoked_by
                       unique parcial (organization_id, employee_id) where revoked_at is null
                       unique parcial (organization_id, user_id)     where revoked_at is null
                       FK compuesta a employees (on delete cascade)
                       select: user_id = auth.uid() o has_role(owner/admin) o records:view

employees              + trigger after update of stage: al pasar a 'exited', revoked_at en
                       employee_accounts vivas y en portal_invitations pendientes del legajo,
                       con write_audit (decisión 5)

portal_invitations     id, organization_id, employee_id, email citext, token_nonce, token_hash
                       (unique), expires_at (<= 30 días), accepted_at, revoked_at,
                       send_count (1 a 5), invited_by, created_at
                       unique parcial (organization_id, employee_id)
                         where accepted_at is null and revoked_at is null
                       select: records:view, con grant select a authenticated solo de las
                         columnas sin secretos (todo menos token_nonce y token_hash), patrón de
                         20261205000000_people.sql:1275; service_role conserva el select
                         completo (lo lee admin:export-org, que omite esas dos columnas)

email_outbox           checks de link_table / link_purpose: los valores vigentes (copiar del
                       último cuerpo) + 'portal_invitations' / 'portal_invite'

-- ===== Parte B: enums (migración aparte) =====
alter type public.email_kind add value if not exists 'absence_request_pending';
alter type public.email_kind add value if not exists 'absence_request_reminder';
alter type public.email_kind add value if not exists 'absence_request_decided';
alter type public.email_kind add value if not exists 'absence_notice';
alter type public.email_kind add value if not exists 'absence_cancelled';
alter type public.org_notification_kind add value if not exists 'absence_request_hr';
alter type public.org_notification_kind add value if not exists 'absence_notice';

-- ===== Parte B: tipos nuevos (en la migración principal, como absence_half_day en B13) =====
create type public.absence_self_service as enum ('hr_only', 'request', 'notice');
create type public.absence_request_kind as enum ('request', 'notice');
create type public.absence_request_status as enum ('pending', 'approved', 'rejected', 'withdrawn',
  'cancelled');
create type public.absence_assignment_reason as enum ('manager', 'delegation', 'approver_absent',
  'escalation', 'no_approver', 'hr_reassign', 'resubmitted');
create type public.absence_decision_via as enum ('app', 'email', 'hr_override', 'auto');

-- ===== Parte B: tablas =====
absence_types          + self_service absence_self_service not null default 'hr_only'
                       + min_notice_days smallint not null default 0 check (between 0 and 365)
                       + min_request_days numeric(3,1) not null default 0
                         check (min_request_days between 0 and 60
                                and min_request_days * 2 = trunc(min_request_days * 2))
                       + check (not (self_service = 'notice' and min_request_days > 0))
                       + check (not (self_service = 'notice' and counts_against_balance))
                       update de la semilla: vacation/study/moving/other → request;
                       sick/parental → notice solo where not counts_against_balance (si no,
                       quedan hr_only); private.seed_absence_types redefinida con los modos

absence_request_settings
                       organization_id (pk), enabled bool default false,
                       escalation_days smallint default 3 check (between 0 and 30),
                       email_actions bool default true, allow_negative_balance bool default false,
                       vacation_warnings bool default true, employee_cancel_approved bool default true,
                       portal_proofs bool default false, hr_email citext null (formato y <= 254),
                       updated_by, updated_at
                       select: absences:view

absence_requests       id, organization_id, employee_id, type_id, kind, status,
                       start_on, end_on, half_day, notes (<= 500), proof_file_id (FK compuesta a
                       employee_files con el mismo empleado, on delete set null),
                       version int default 1,
                       submitted_by (auth.users), submitted_at,
                       decided_at, decided_by_user (auth.users, null por mail o auto),
                       decided_by_employee (FK compuesta a employees, null), decision_via,
                       decision_comment (<= 500),
                       decided_by_recent_account bool default false (la cuenta que decidió en
                         la app tenía menos de 7 días; decisión 21),
                       cancelled_at, cancelled_by, created_at, updated_at
                       unique (organization_id, id)  -- destino de las FKs compuestas
                       FK compuestas a employees (on delete cascade) y absence_types
                       check (end_on >= start_on and end_on - start_on <= 366)
                       check (half_day <> 'both' or end_on > start_on)
                       -- decided_at: obligatorio en approved/rejected, null en pending/withdrawn,
                       -- libre en cancelled (una aprobada anulada lo conserva; decisión 9).
                       -- OJO: no usar "(status in (approved, rejected)) = (decided_at is not
                       -- null)", que rompe approved → cancelled.
                       check (status not in ('approved','rejected') or decided_at is not null)
                       check (status not in ('pending','withdrawn') or decided_at is null)
                       check ((status = 'cancelled') = (cancelled_at is not null))
                       check (status <> 'rejected' or length(trim(decision_comment)) >= 1)
                       exclude using gist (organization_id with =, employee_id with =,
                         daterange(start_on, end_on, '[]') with &&) where (status = 'pending')
                       índices: (organization_id, status, submitted_at), (organization_id,
                         employee_id, start_on)
                       select: absences:view

absences               + request_id uuid null unique, FK compuesta (organization_id, request_id)
                         a absence_requests

absence_request_assignments
                       id, organization_id, request_id, approver_employee_id (null = cola RRHH),
                       on_behalf_of_employee_id (null), reason, escalation_level smallint
                       default 0, assigned_at, notified_at, reminded_at, ended_at
                       unique (organization_id, id)
                       FKs compuestas a absence_requests y a employees (aprobador y "en nombre
                         de")
                       unique parcial (organization_id, request_id) where ended_at is null
                       check (approver_employee_id is null or approver_employee_id <> on_behalf…)
                       índice parcial (organization_id, notified_at) where notified_at is null
                         and ended_at is null
                       select: absences:view

absence_action_links   id, organization_id, assignment_id (unique), token_nonce, token_hash
                       (unique), expires_at, consumed_at, created_at
                       FK compuesta a absence_request_assignments (on delete cascade)
                       enable + force RLS, sin políticas y sin grants (como
                         onboarding_buddy_links): solo funciones definer

absence_approval_delegations
                       id, organization_id, delegator_employee_id, delegate_employee_id,
                       starts_on, ends_on, created_by, created_at, ended_at, ended_by
                       check (delegate_employee_id <> delegator_employee_id)
                       check (ends_on >= starts_on and ends_on - starts_on <= 180)
                       exclude using gist (organization_id with =, delegator_employee_id with =,
                         daterange(starts_on, ends_on, '[]') with &&) where (ended_at is null)
                       select: absences:view

email_outbox           checks: + 'absence_action_links' / 'absence_action'
```

RPCs (`security definer`, `set search_path = ''`, `revoke execute ... from public, anon`;
permiso → fila dentro de la empresa → escritura → `audit_log` en la misma transacción; auditoría
solo con ids, fechas y estados, nunca notas):

```text
-- ===== Parte A =====
private.current_employee(p_org) returns uuid
    -- empleado vinculado a auth.uid() en p_org: cuenta sin revoked_at, employee.stage <> 'exited'
    -- y (exit_date is null o exit_date >= org_today): un offboarding vencido que RRHH todavía no
    -- cerró (complete_offboarding) ya no entra
private.write_portal_audit(p_org, p_action, p_target_type, p_target_id, p_metadata, p_ip)
    -- decisión 31: insert en audit_log si current_employee(p_org) no es null o hay membresía
    -- activa; si no, 42501. Sin grant (solo la llaman RPCs definer de B14)
private.employees_portal_on_exit() returns trigger
    -- decisión 5: al pasar a 'exited', revoca cuentas vivas e invitaciones pendientes
public.portal_accounts() returns table (account_id, organization_id, organization_name,
    organization_timezone, logo_path, employee_id, first_name)              cualquier autenticado
    -- solo las cuentas vivas del que llama, con la misma regla que current_employee
    -- (organizations no es legible sin membresía)
public.portal_me(p_org) returns jsonb                                       current_employee
    -- nombre, puesto, área, nombre del jefe, fecha de ingreso, flags (tiene reportes,
    -- aprobaciones pendientes, delegación vigente), settings visibles para el portal
public.create_portal_invitations(p_org, p_items jsonb, p_send bool, p_ip) returns jsonb
    -- items: [{employeeId, email, tokenHash, tokenNonce}] (<= 200)          records:edit
    -- valida empleado de la empresa, no exited, sin cuenta viva, y que email sea su mail
    -- laboral o personal (decisión 2); antes de escribir, compara la cantidad con la cuota
    -- diaria restante menos 100 y si no alcanza rechaza todo (email_quota_exceeded + cuántas
    -- entran hoy); revoca la pendiente previa; encola portal_invitation con email_enqueue
    -- (link_table 'portal_invitations', recipient_type 'employee'); devuelve
    -- [{employeeId, invitationId, status}]
public.list_portal_access(p_org, p_employee uuid default null) returns jsonb records:view
    -- estado por empleado: cuenta (origen, alta, revocada), invitación (mail, vence,
    -- send_count, estado); nunca token_hash ni token_nonce
public.resend_portal_invitation(p_org, p_invitation, p_ip)                  records:edit
public.revoke_portal_invitation(p_org, p_invitation, p_ip)                  records:edit
public.revoke_employee_account(p_org, p_employee, p_ip)                     records:edit
public.link_member_employee(p_org, p_membership, p_employee, p_ip)          owner/admin
public.unlink_member_employee(p_org, p_membership, p_ip)                    owner/admin
public.portal_invitation_preview(p_token_hash, p_ip) returns jsonb          solo service_role
    -- {status, orgName, firstName, email}; misma respuesta para inválida/vencida/usada; rate limit
public.portal_invitation_accept(p_token_hash, p_user_id, p_ip) returns jsonb  solo service_role
    -- bloquea la invitación, revalida, inserta employee_accounts (origin portal_invitation),
    -- marca accepted_at, audita; 'already_linked' si el usuario ya tiene cuenta viva ahí
public.email_render_context(p_id)                    redefinida: + rama 'portal_invitations'
                                                     (link vivo: no aceptada, no revocada, no
                                                     vencida, empleado no exited)
public.portal_orphan_users(p_revoked_before timestamptz, p_limit int) returns setof uuid
    -- solo service_role (decisión 5, si el usuario confirma el borrado): usuarios sin
    -- membresías activas ni cuentas vivas en ninguna empresa, con su última cuenta revocada
    -- antes de p_revoked_before
-- Toda FK de las tablas de B14 hacia auth.users es "on delete set null", salvo
-- employee_accounts.user_id (cascade): borrar un usuario nunca falla por una solicitud vieja.

-- ===== Parte B =====
private.add_business_days(p_org uuid, p_from date, p_n int) returns date
    -- lunes a viernes; p_org sin uso hasta B17, que redefine el cuerpo con la misma firma
private.absence_route_approver(p_org, p_employee, p_today date, p_level int)
    returns (approver_employee_id uuid, on_behalf_of uuid, reason absence_assignment_reason)
    -- como mucho 5 niveles con arreglo de visitados; ciclo, solicitante o tope → cola RRHH
private.absence_assign(p_org, p_request, p_approver, p_on_behalf, p_reason, p_level) returns uuid
    -- cierra la asignación vigente (ended_at) y su link (consumed_at), inserta la nueva con
    -- notified_at null; si es cola RRHH: org_notifications + mail a hr_email (si hay) y
    -- notified_at = now()
private.absence_decide(p_org, p_request, p_decision, p_comment, p_via, p_user, p_employee)
    -- común a app y mail: aprueba (inserta absences con request_id; exclusion_violation →
    -- 'absence_overlap') o rechaza; cierra asignación y link; encola absence_request_decided
public.upsert_absence_type(...)       redefinida: acepta selfService, minNoticeDays y minRequestDays
public.save_absence_request_settings(p_org, p_patch jsonb, p_ip)            absences:edit
public.vacation_balance_inputs(p_org, p_employee, p_year) returns jsonb
    -- {hireDate, exitDate, absences:[{startOn,endOn,halfDay,countsAgainstBalance}],
    --  adjustments:[days], pending:[{startOn,endOn,halfDay}]}
    -- puede: absences:view | current_employee = p_employee | jefe directo vinculado |
    --        aprobador vigente de una pendiente de p_employee
public.portal_absence_overview(p_org, p_year) returns jsonb                 current_employee
    -- tipos con self_service <> 'hr_only', mis solicitudes del año, mis próximas ausencias
public.submit_absence_request(p_org, p_request jsonb, p_ip) returns jsonb   current_employee
    -- p_request = {typeId, startOn, endOn, halfDay?, notes?} (sin employeeId: sale de la sesión)
    -- comunes: rate limit y tope de 20 pending (decisión 32), etapa y fechas del legajo
    -- (decisión 8), auditoría con write_portal_audit (decisión 31)
    -- request: valida tipo, min_notice_days, min_request_days (below_min_days; días con la
    --          misma regla que countAbsenceDays), superposiciones; crea la solicitud y la asignación
    -- notice: rechaza si pisa una pending propia (request_overlap) o una ausencia
    --         (absence_overlap); crea la solicitud approved + la ausencia, mail absence_notice
    --         al jefe (sin tipo) y org_notification absence_notice
    -- devuelve {requestId, assignmentId|null}
public.update_absence_request(p_org, p_id, p_request jsonb, p_version, p_ip)   dueño, pending
public.withdraw_absence_request(p_org, p_id, p_ip)                             dueño, pending
public.cancel_approved_absence_request(p_org, p_id, p_ip)                      dueño (decisión 11)
public.attach_absence_request_proof(p_org, p_id, p_file, p_name, p_ip)         dueño, portal_proofs
public.list_my_absence_approvals(p_org) returns jsonb       asignaciones vigentes del que llama
public.absence_request_context(p_org, p_id) returns jsonb   aprobador vigente | absences:view
    -- solicitud (sin comprobante), equipo en el rango ±7 días (nombre, fechas, estado), datos
    -- para avisos; tipo null si kind = 'notice' y el que llama no tiene absences:view
public.decide_absence_request(p_org, p_id, p_decision text, p_comment, p_version, p_ip)
    -- 'approve' | 'reject'; aprobador vigente (via app) o escritor de ausencias (hr_override);
    -- nunca el propio solicitante (decisión 21)
public.reassign_absence_request(p_org, p_id, p_approver_employee uuid null, p_ip)   escritores
public.hr_cancel_absence_request(p_org, p_id, p_ip)                                 escritores
    -- pending → cancelled (cierra asignación y link, sin decided_at); approved → cancelled y
    -- anula la ausencia (como cancel_absence); decision_via 'hr_override'
public.set_absence_delegation(p_org, p_delegator, p_delegate, p_starts_on, p_ends_on, p_ip)
    -- el delegador es current_employee, o escritores de ausencias para cualquiera
public.end_absence_delegation(p_org, p_id, p_ip)                    el delegador | escritores
public.portal_delegate_candidates(p_org, p_query) returns table     solo si tengo reportes
    -- empleados activos por nombre (>= 2 letras, <= 20 filas): id, nombre, puesto
public.my_team_absences(p_org, p_from, p_to) returns table          jefe vinculado
    -- reportes directos: aprobadas y pendientes, sin tipo, <= 62 días
public.create_absence / update_absence / cancel_absence       redefinidas (decisión 14 y 11)
public.absence_assignment_notify(p_items jsonb, p_ip) returns jsonb
    -- solo service_role. p_items = [{assignmentId, tokenHash, tokenNonce}] (1 a 50), cada ítem
    -- por separado (decisión 19). Por ítem: bloquea la asignación; si ya está notificada, no
    -- hace nada (already_notified). Revalida que esté vigente y la solicitud pending; si
    -- email_actions y el aprobador tiene mail laboral, crea el link (7 días) y encola
    -- absence_request_pending con link (email_enqueue con cuota capturada, decisión 27); si no
    -- tiene mail laboral pero sí cuenta viva, encola el mismo kind sin link al mail de la
    -- cuenta; marca notified_at. Devuelve [{assignmentId, status}]
public.absence_requests_pending_notifications(p_limit int) returns setof uuid   solo service_role
public.run_absence_request_jobs(p_now timestamptz) returns jsonb                solo service_role
    -- por empresa con enabled y escalation_days > 0, en su zona horaria: recordatorios
    -- (reminded_at) y escalaciones (nueva asignación sin notificar: la notifica el sweep);
    -- para toda empresa con fila de settings: re-ruteo de aprobadores no alcanzables y
    -- cancelación de pending de solicitantes exited (decisión 23); for update skip locked
public.absence_action_resolve(p_token_hash, p_ip) returns jsonb        solo service_role
    -- rate limit por IP y por link; misma respuesta 'invalid' para desconocido, vencido,
    -- consumido, asignación cerrada o solicitud no pendiente; devuelve resumen sin notas
    -- (hasNotes), equipo solo en las fechas pedidas (<= 10, sin tipo) y vacation inputs del
    -- solicitante (decisión 18)
public.absence_action_decide(p_token_hash, p_decision, p_comment, p_ip) returns jsonb
    -- solo service_role; bloquea link + asignación + solicitud; private.absence_decide con
    -- via 'email'; consume el link
public.absence_request_render_vars(p_outbox_id) returns jsonb          solo service_role (worker)
public.email_render_context(p_id)     redefinida: + rama 'absence_action_links' (link vivo)
```

Server functions (patrón B2/B13: `src/lib/<dominio>.functions.ts` + `src/server/<dominio>/` +
`src/lib/<dominio>/{types,schemas,queries,hooks}.ts`):

- **Portal (A):** `getPortalAccountsFn`, `getPortalMeFn`, `switchPortalOrganizationFn`,
  `previewPortalInvitationFn`, `acceptPortalInvitationFn`; RRHH: `createPortalInvitationsFn`,
  `resendPortalInvitationFn`, `revokePortalInvitationFn`, `revokeEmployeeAccountFn`,
  `listPortalAccessFn`; Admin: `linkMemberEmployeeFn`, `unlinkMemberEmployeeFn`.
- **Solicitudes (B):** `getPortalAbsenceOverviewFn`, `getMyVacationBalanceFn`,
  `submitAbsenceRequestFn`, `updateAbsenceRequestFn`, `withdrawAbsenceRequestFn`,
  `cancelApprovedAbsenceRequestFn`, `attachAbsenceRequestProofFn`, `listMyApprovalsFn`,
  `getAbsenceRequestContextFn`, `decideAbsenceRequestFn`, `setAbsenceDelegationFn`,
  `endAbsenceDelegationFn`, `searchDelegateCandidatesFn`, `listMyTeamAbsencesFn`; RRHH:
  `listAbsenceRequestsFn`, `reassignAbsenceRequestFn`, `hrCancelAbsenceRequestFn`,
  `getAbsenceRequestSettingsFn`, `saveAbsenceRequestSettingsFn`, `listAbsenceDelegationsFn`;
  públicas: `resolveAbsenceActionFn` (GET), `decideAbsenceActionFn` (POST).

## Tareas

Orden: T0 → T1 → (T2 ‖ T4) → T3 → T5 → T6 → T7, con T8 en paralelo a T6/T7 → T9 → T10 → T11.
Si B17 ya está en `main` (orden recomendado en `docs/plan/README.md`), la T4 suma además la
migración `20270104002000_b14_holidays_balance.sql` (ver "Dependencias", B17). T4 corre en paralelo con T2 y T3 (toca solo `supabase/` y
`scripts/org-lifecycle.ts`, que T2 y T3 no tocan). Las tareas que agregan rutas (T2, T6 y T7)
van una después de otra por `src/routeTree.gen.ts`. T3 y T5 tocan los mismos archivos de mail
(`links/index.ts`, `worker.ts`, `render.ts`, `catalog.ts`) y `cron/jobs.ts`: van en serie.

### T0. Contrato — esfuerzo alto

Escribir `docs/B14-DESIGN.md` contra el código del momento: nombres exactos de migraciones,
columnas, constraints y firmas; el **cuerpo vigente** de cada función que se redefine (copiarlo
de la última migración que la toca **al momento de ejecutar**, no de este plan:
`email_render_context`, `create_absence`, `update_absence`, `cancel_absence`,
`upsert_absence_type`, `private.seed_absence_types` y los dos `check` del outbox; si otro bloque
nuevo, como B15, B16, B20 o B21, ya los redefinió, partir de ese); cómo se extiende `Session` y
`toClient`; el flujo de aceptación del portal; la página `/r/$token`; plantillas de catálogo y
variables; códigos de error nuevos; y la **lista de archivos exclusivos por tarea** (confirma o
corrige la de abajo). Si otro bloque ya planificó cuentas de empleado (B21, B20), unificar acá
el modelo de `employee_accounts` antes de construir. Sin código.

Además, la T0:

- aplica la **regla de orden** del modelo de datos: lista cada objeto que B14 redefine, la última
  migración de `main` que lo toca y su timestamp; si alguno es posterior a `20270101099999`,
  frena y pide al coordinador el timestamp nuevo antes de la T1;
- confirma que `private.write_audit` sigue exigiendo membresía y fija la firma de
  `private.write_portal_audit` (decisión 31);
- si B21 ya está en `main`, el cambio de acceso de `login` va en `finishSignIn` (no en
  `login()`), y el portal suma `private.sso_satisfied(org)` donde B21 lo pida (ver
  "Dependencias");
- si B17 ya está en `main`, fija el contenido de `20270104002000_b14_holidays_balance.sql`
  (contenido de la T5b de B17 más la `upsert_absence_type` combinada) para la T4;
- si B18 ya está en `main`, la T4 conecta `private.coverage_blocking_blackouts`; el resto de la
  integración es de la T6 de B18, que corre después como seguimiento (no es tarea de B14);
- lista los códigos de error nuevos con su HTTP y su texto es/en (ver T5).

### Parte A. Portal del colaborador

**T1. Migración del portal y pgTAP — esfuerzo alto (no bajar)**

- `supabase/migrations/20270101000000_employee_portal_enums.sql` y
  `supabase/migrations/20270101000100_employee_portal.sql` con el modelo y las RPCs de la parte A.
- `supabase/tests/database/b14_portal.test.sql`:
  - un usuario con cuenta de portal y **sin membresía** hace `select` sobre **cada tabla y vista
    de `public`** (loop con SQL dinámico sobre `pg_tables` y `pg_views`) y recibe 0 filas, salvo
    su propia fila de `employee_accounts` y su `profiles`; un `insufficient_privilege`
    (`42501`, tablas sin `grant`) cuenta como aprobado;
  - `current_employee` devuelve null con cuenta revocada, empleado `exited`, `offboarding` con
    `exit_date` anterior a hoy u otra empresa;
  - `list_portal_access`: con `records:view` devuelve estado de cuenta e invitación sin
    `token_hash` ni `token_nonce`; sin `records:view` o de otra empresa, `42501`;
  - `portal_accounts` devuelve solo las cuentas vivas propias;
  - `private.write_portal_audit`: con cuenta viva escribe con `actor_user_id` = el usuario; sin
    cuenta ni membresía da `42501`; `authenticated` no la puede ejecutar directo;
  - pasar el legajo a `exited` revoca la cuenta y la invitación pendiente (trigger) y audita;
    después se puede vincular al mismo usuario con otro legajo de la empresa;
  - `create_portal_invitations`: con `records:view` falla; empleado de otra empresa, `exited` o
    con cuenta viva se rechaza; un mail que no es el laboral ni el personal del legajo se
    rechaza; una segunda invitación revoca la pendiente; más de 200 ítems falla; un lote que no
    entra en la cuota (menos la reserva de 100) falla entero sin crear nada; encola un mail por
    ítem con `link_table = 'portal_invitations'`; el sexto reenvío falla;
  - `portal_invitations`: un usuario con `records:view` puede leer el estado pero **no**
    `token_hash` ni `token_nonce` (`42501` al pedir esas columnas);
  - `portal_invitation_preview` / `portal_invitation_accept`: `authenticated` no puede
    ejecutarlas; vencida, revocada o aceptada responden igual; aceptar dos veces falla; aceptar con
    un usuario que ya tiene cuenta viva en esa empresa devuelve `already_linked`;
  - `link_member_employee`: solo owner/admin; la membresía tiene que ser de la empresa y activa;
    un vínculo vivo por empleado y por usuario;
  - `portal_orphan_users`: `authenticated` no la puede ejecutar; no devuelve a un usuario con
    membresía o con una cuenta viva en otra empresa, ni a uno revocado hace menos del corte;
  - `email_render_context` no devuelve el link de una invitación aceptada o revocada;
  - auditoría de crear, reenviar, revocar, aceptar, vincular y desvincular.
- `supabase/tests/database/00_security_lint.test.sql`: las RPCs del portal reciben `p_org` y
  autorizan con `private.current_employee`, no con `can_access`, `has_role` ni
  `require_access`, así que el chequeo 6 las rechaza. La T1 amplía ese chequeo para aceptar
  `private.current_employee` en el cuerpo (con un caso que lo pruebe); el chequeo 7 sigue
  igual (`42501` con argumentos nulos y un usuario sin cuenta). Con eso, B18 no necesita su
  línea en `sec_porg_exceptions` para `coverage_request_notice`.
- `scripts/org-lifecycle.ts` (+ `org-lifecycle.test.ts`): `employee_accounts` en
  `EXPORT_TABLES` (alcance `org`) y `portal_invitations` en `EXPORT_TABLES` omitiendo
  `token_hash` y `token_nonce`; `orphanUsers` suma los usuarios cuyo único vínculo con la
  plataforma era una cuenta de portal de esa empresa (sin membresías ni cuentas en otra), con su
  test. `scripts/delete-org.ts`: lee esas cuentas antes del borrado en cascada y las suma a
  `orphan_user_ids` (decisión 5).
- **Aceptación:** todos los casos de arriba en verde después de `db reset` en un stack privado,
  los tests anteriores (`00_` a `b13_`) siguen en verde, `bunx vitest run scripts/` en verde
  (el test de `org-lifecycle` exige que toda tabla nueva esté clasificada) y el `db lint` de
  `public` y `private` no da errores.

**T2. Sesión, login y shell del portal — esfuerzo alto (no bajar; toca auth)** (después de T1;
en paralelo con T4)

- `src/server/auth/session.ts`: `Session.employeeAccounts: SessionEmployeeAccount[]` (`id`,
  `organizationId`, `organizationName`, `organizationTimezone`, `employeeId`) leído con
  `rpc("portal_accounts")`; `activeOrganizationId` no cambia (sigue siendo de membresías).
- `src/server/auth/cookies.ts`: `readPortalOrg` / `writePortalOrg` (cookie `huma-portal-org`).
- `src/server/auth/actions.ts`: `login` acepta `memberships` **o** `employeeAccounts`
  (`no_access` solo sin ninguna) y devuelve `home: "/dashboard" | "/portal"`; `switchOrganization`
  sin cambios. La auditoría de `auth.login` y `auth.logout` usa `activeOrganizationId` y, si es
  null, la empresa de la primera cuenta de portal.
- `toClient(session)` (en `src/lib/auth.functions.ts`) incluye `employeeAccounts` (sin tokens).
- Recuperar contraseña: no cambia el servidor (no mira membresías); el reseteo termina en
  `/dashboard`, que para una cuenta solo de portal redirige a `/portal` (probarlo).
- `src/server/auth/portal-accept.ts` (+ `portal-accept.test.ts`): `previewPortalInvitation` y
  `acceptPortalInvitation` copiando `acceptInvitation` (guard de intentos y captcha, rechazo si
  hay sesión de otro mail, `createUser` o contraseña de la cuenta existente, RPC de aceptación,
  borrado del usuario creado si la RPC falla, inicio de sesión, cookie `huma-portal-org`).
- `src/server/portal/context.ts` (+ test): `requirePortal(session)` devuelve un `PortalContext`
  con `db`, `userId`, `orgId`, `employeeId`, `timezone` e `ip`. La empresa sale de
  `huma-portal-org` solo si hay una cuenta ahí; si no, la primera; sin cuentas, 403.
- `src/lib/auth.functions.ts`: `requireSessionFn` devuelve además `portal: true` cuando no hay
  membresías pero sí cuentas de portal; `requirePortalSessionFn` nuevo (sesión + MFA ok + al menos
  una cuenta). `src/lib/portal-auth.functions.ts`: preview y accept.
- Rutas: `src/routes/auth.accept-portal.tsx` (con link a `/privacy` junto al botón de crear la
  cuenta: Ley 25.326, art. 6; el texto legal definitivo es de B10), `src/routes/portal.tsx`
  (layout con guard, shell propio mobile-first, selector de empresa si hay más de una cuenta,
  idioma, salir) y
  `src/routes/portal.index.tsx` (placeholder "Hola, <nombre>"); `src/routes/dashboard.tsx`
  redirige a `/portal` si `requireSessionFn` devuelve `portal: true`; `src/routes/login.tsx` usa
  `home` cuando no hay `redirect`; `src/routeTree.gen.ts`.
- `src/components/dashboard-shell.tsx`: entrada "Mi portal" si la sesión tiene cuenta de portal en
  la empresa activa.
- `src/lib/portal.functions.ts`, `src/lib/portal/{types,schemas,queries,hooks}.ts`:
  `getPortalAccountsFn`, `getPortalMeFn`, `switchPortalOrganizationFn`.
- i18n: `src/locales/{es,en}/portal.ts` (namespace nuevo).
- Verificar que `authMiddleware` y `getMfaState` funcionan sin membresías (hoy `computeState`
  toma la membresía activa como opcional).
- **Aceptación:**
  - un usuario solo de portal inicia sesión y cae en `/portal`; entrar a `/dashboard` lo
    redirige a `/portal`; un miembro sin cuenta de portal que entra a `/portal` ve "no tenés un
    legajo vinculado" (no un error);
  - un miembro vinculado ve "Mi portal" y navega entre los dos sin perder la empresa activa del
    dashboard (`huma-org` no cambia al usar el portal);
  - aceptar una invitación crea la cuenta e inicia sesión; con un mail que ya tiene cuenta pide
    esa contraseña; si la RPC de aceptación falla, el usuario recién creado no queda;
  - las server functions del dashboard llamadas con la sesión de un usuario solo de portal
    responden 403 (no 500): probarlo con una muestra (`listAbsencesFn`, `listOrgNotificationsFn`,
    una de `people.functions.ts` y una de `admin.functions.ts`) y revisar con grep que toda
    server function con `authMiddleware` pase por `requireModule`, `requireRole` o
    `withFilesContext`; las que no, listarlas en el reporte con lo que devuelven;
  - los tests de `session`, `actions`, `portal-accept` y `context` están en verde.
- **Si B21 ya está en `main`:** el cambio de acceso de `login` se hace en `finishSignIn` (ver
  "Dependencias", B21); las dos tareas tocan `src/server/auth/actions.ts` y no corren en
  paralelo.

**T3. Invitaciones al portal y vínculo de miembros — esfuerzo medio** (después de T2)

- `src/server/portal/invitations.ts`, `src/lib/portal-admin.functions.ts`,
  `src/lib/portal/admin-{schemas,queries,hooks}.ts`: genera `newDerivedLink("portal_invite")` por
  ítem y llama `create_portal_invitations`; reenviar, revocar, revocar cuenta, estado por
  empleado; vincular y desvincular miembros.
- Mail: `src/server/links/index.ts` (`LinkPurpose` + `portal_invite`),
  `src/server/email/worker.ts` (`LINK_PURPOSES` y `linkUrlFor` → `/auth/accept-portal?token=`),
  `src/server/email/render.ts` (`case "portal_invitation"`),
  `src/server/email/templates/catalog.ts` (plantilla es/en); tests de `worker.test.ts` y
  `render.test.ts`. `src/server/email/context.ts` no se toca (valida `kind` como `z.string()`).
- El diálogo de invitación ofrece solo los mails del legajo (laboral o personal, decisión 2);
  el masivo muestra cuántos ítems entran hoy en la cuota y, si la RPC responde
  `email_quota_exceeded`, el número que devuelve; arriba de 50 ítems advierte que el proveedor
  de mail puede demorarlos (verificar plan de Resend).
- **Borrado automático de huérfanos** (decisión 5; por defecto sí, salvo que el usuario diga
  que no en "Decisiones tuyas"; la RPC de la T1 se crea igual): `src/server/portal/purge.ts` (+ test) y la entrada `portal.purge_orphans` en
  `src/server/cron/jobs.ts` (una vez por día, por ejemplo 05:10 UTC, presupuesto 15 s, como
  mucho 20 usuarios por corrida): pide a la RPC `portal_orphan_users` (de la T1) los usuarios
  sin membresías ni cuentas vivas en ninguna empresa cuya última cuenta se revocó hace más de
  90 días, vuelve a chequear cada uno justo antes y lo borra con
  `auth.admin.deleteUser`; audita con `writeAudit` (`employee_account.user_purged`, solo ids).
- UI: `src/components/portal/portal-access-card.tsx` (estado, invitar, reenviar, revocar),
  `src/components/portal/bulk-invite-dialog.tsx` y `src/components/portal/member-employee-link.tsx`
  (en la lista de miembros de `src/routes/dashboard.admin.tsx`, con la sugerencia por mail).
  Montaje según lo que haya en `main` al ejecutar (ver "Dependencias", B22): sin B22, la tarjeta va
  en el detalle del legajo de `src/routes/dashboard.records.tsx` y el diálogo masivo en su
  cabecera; con B22, la tarjeta va en la pestaña `summary`
  (`src/components/person/tabs/summary-tab.tsx`), la acción "Invitar al portal" en
  `src/components/person/person-actions.tsx` y el diálogo masivo en la cabecera de
  `src/routes/dashboard.people.index.tsx`.
- i18n: `src/locales/{es,en}/portalAdmin.ts`.
- **Aceptación:**
  - con `records:edit` se invita (uno y masivo), se reenvía y se revoca; con `records:view` se
    ve el estado y los botones no están, y la server function responde 403;
  - el mail de invitación sale por la cola con link a `/auth/accept-portal` (worker en modo
    prueba) y el link deja de servir al aceptarlo o revocarlo;
  - solo owner/admin vincula miembros; la sugerencia por mail aparece y nada se vincula sin
    confirmar;
  - el diálogo no deja escribir un mail que no sea del legajo; un lote que no entra en la cuota
    muestra el mensaje traducido con cuántas entran hoy y no crea ninguna invitación;
  - estados vacíos y de error traducidos (es/en): legajo sin mails ("cargá un mail en el
    legajo"), empleado `exited`, invitación vencida, error de red;
  - `worker.test.ts` y `render.test.ts` cubren el purpose y el kind nuevos.

### Parte B. Solicitudes y aprobación

**T4. Migración de solicitudes y pgTAP — esfuerzo alto (no bajar)** (después de T1; en paralelo
con T2 y T3)

- `supabase/migrations/20270101000200_absence_requests_enums.sql` y
  `supabase/migrations/20270101000300_absence_requests.sql`.
- Si B17 ya está en `main` (orden recomendado): también
  `supabase/migrations/20270104002000_b14_holidays_balance.sql` y
  `supabase/tests/database/b17_b14_holidays.test.sql`, con el contenido y los tests de la T5b de
  B17 más la `upsert_absence_type` combinada (ver "Dependencias", B17).
- Si B18 ya está en `main` (su migración `20270105000000_coverage.sql` tiene timestamp posterior,
  pero puede mergearse antes): `submit_absence_request` y `update_absence_request` llaman a
  `private.coverage_blocking_blackouts` y rechazan con `P0001 'blackout_blocked'` (solo
  `kind = 'request'`; las dos RPCs en `plpgsql`, regla de orden). Si B18 no está, no se hace
  nada: lo conecta la T6a de B18.
- `scripts/org-lifecycle.ts`: `absence_request_settings`, `absence_requests`,
  `absence_request_assignments` y `absence_approval_delegations` en `EXPORT_TABLES` (alcance
  `org`; las notas se exportan, como en `absences`); `absence_action_links` en
  `EXCLUDED_TABLES` ("approval link hashes and nonces: credentials, never exported"). La T1 ya
  tocó este archivo; T2 y T3 no lo tocan, así que no hay choque con el paralelo.
- `supabase/tests/database/b14_absence_requests.test.sql`:
  - **cuenta de portal sin membresía** (no un miembro): pedir, editar, retirar, cancelar,
    delegar y decidir como aprobador funcionan de punta a punta y dejan su fila en `audit_log`
    con `actor_user_id` = el usuario (regresión de la decisión 31: con `write_audit` darían
    `42501`);
  - enviar como uno mismo funciona; el payload no acepta `employeeId`; tipo `hr_only`, archivado o
    de otra empresa se rechaza; `min_notice_days` se aplica a `request` y no a `notice`; rango
    inválido se rechaza;
  - `min_request_days`: con mínimo 7, un pedido de 6 días (o de 6,5 con medio día) falla con
    `below_min_days` al enviar y al editar; uno de 7 pasa; con mínimo 0 no se controla;
    `create_absence` de RRHH con menos días que el mínimo **no** falla; `upsert_absence_type`
    rechaza mínimo > 0 en un tipo `notice` y valores fuera de 0 a 60 o que no son múltiplos
    de 0,5;
  - etapa y fechas: un `upcoming_hire` no puede pedir; antes de `hire_date` o después de
    `exit_date` se rechaza;
  - límites: la solicitud 21 `pending` falla; pasar el rate limit de envíos falla;
  - un `notice` sobre una `pending` propia da `request_overlap`;
  - estados: `approved` → `cancelled` conserva `decided_at` y no viola ningún check;
    `hr_cancel_absence_request` sobre una `pending` la deja `cancelled` sin `decided_at` y cierra
    asignación y link;
  - ruteo con ciclo (A jefe de B, B jefe de A, A ausente hoy) y con más de 5 niveles de jefes
    ausentes: termina en la cola de RRHH sin colgarse;
  - una `pending` sobre otra `pending` o sobre una ausencia activa se rechaza; tras retirar, se
    permite;
  - `notice` crea la solicitud `approved` y la ausencia con `request_id`; un tipo `notice` con
    `counts_against_balance` viola el check y `upsert_absence_type` lo rechaza con `22023`;
  - migración sobre datos reales: una empresa con `sick` marcado `counts_against_balance` antes
    de migrar queda con `sick` en `hr_only` y la migración no falla;
  - un `notice` puede empezar hasta 7 días atrás y no 8; una `request` no puede empezar en el
    pasado; un `notice` sobre una ausencia aprobada da `absence_overlap`;
  - ruteo: jefe; sin jefe → RRHH; jefe `exited` → RRHH; delegación vigente → delegado con
    `on_behalf_of`; delegado = solicitante → se saltea; jefe ausente hoy → jefe del jefe; jefe sin
    mail ni cuenta → siguiente nivel; **nunca** el solicitante;
  - decidir: el aprobador vigente (cuenta vinculada) puede; el de una asignación cerrada no;
    otro empleado no; un escritor de ausencias puede con `hr_override`; **nadie** aprueba lo
    propio (por vínculo y por mail laboral = mail de la cuenta); aprobar crea la ausencia con
    `request_id`; aprobar contra una ausencia superpuesta da `absence_overlap` y queda `pending`;
    rechazar sin comentario falla; versión vieja falla;
  - retirar `pending` funciona y `approved` no; cancelar aprobada futura funciona y anula la
    ausencia; empezada o con `employee_cancel_approved = false` falla;
  - `cancel_absence` de RRHH sobre una ausencia con `request_id` deja la solicitud `cancelled`;
    `create_absence` / `update_absence` sobre una `pending` da `request_overlap`;
  - RLS: `absence_requests`, asignaciones y delegaciones solo con `absences:view`; la cuenta de
    portal y el líder sin módulo ven 0 filas directo;
  - `vacation_balance_inputs`: uno mismo, jefe vinculado, aprobador vigente y `absences:view`
    pueden; otro empleado, otra empresa o un miembro sin permiso no;
  - `absence_request_context` nunca devuelve el comprobante; en `notice` el tipo sale null para
    el líder;
  - mails: `absence_request_decided` una sola vez por estado; `absence_notice` al jefe sin el
    tipo en `params`; `org_notifications` al pasar a la cola de RRHH; con cuota llena (incluido
    el mail con link) la decisión igual se guarda y la fila queda `suppressed` / `quota`;
  - auditoría de cada transición sin notas.
- `supabase/tests/database/b14_absence_actions.test.sql`:
  - `absence_assignment_notify`, `absence_action_resolve`, `absence_action_decide`,
    `run_absence_request_jobs` y `absence_request_render_vars`: `authenticated` no puede ejecutar;
  - notificar es idempotente (el mismo ítem dos veces, y dos lotes con el mismo id, dejan un solo
    link y un solo mail); un lote de más de 50 falla; con `email_actions = false` no crea link;
    sin mail laboral pero con cuenta viva encola el mail **sin** link al mail de la cuenta;
  - resolver: desconocido, vencido, consumido, asignación cerrada y solicitud no pendiente dan la
    misma respuesta; rate limit por IP y por link; la respuesta no trae notas y el equipo se
    limita a las fechas pedidas;
  - decidir por link aprueba y consume; segundo uso inválido; link de una asignación escalada
    inválido; aprobador `exited` inválido; auditoría con `via = 'email'` y actor null;
  - escalación: dos empresas con husos distintos; escala después de N días hábiles; correr dos
    veces no duplica; al jefe del jefe y, tras 2, a RRHH; un recordatorio en N−1; una
    asignación de la cola de RRHH nunca escala ni recibe recordatorio; con la empresa apagada o
    con `escalation_days` en 0 no escala ni recuerda, pero sí limpia: re-rutea la asignación de
    un aprobador que pasó a `exited` y deja `cancelled` la `pending` de un solicitante `exited`;
  - `email_render_context` devuelve el link solo mientras está vivo.
- **Aceptación:** todos los casos de los dos archivos en verde después de `db reset`, los tests
  anteriores siguen en verde (en especial `b13_absences`, porque se redefinen `create_absence`,
  `update_absence`, `cancel_absence` y `upsert_absence_type`), `bunx vitest run scripts/` en
  verde y `db lint` no da errores.

**T5. Reglas, servicio, mails y cron de solicitudes — esfuerzo alto (no bajar; emite links con
service role)** (después de T3 y T4)

- `src/lib/absences/vacation-rules.ts` (+ `vacation-rules.test.ts`): avisos de la decisión 13 y
  `availableWithPending(balance, pending)`; casos: período que cruza el año, tramo de 6 y de 7
  días, inicio lunes y no lunes, aviso de menos de 30 días, medio día, exceso con pendientes. No
  cambia `vacation-balance.ts`.
- `src/server/absence-requests/service.ts` (+ `service.test.ts`): todas las server functions de la
  parte B (con `requirePortal` para el colaborador y el aprobador, `requireModule` para RRHH);
  balance con `vacation_balance_inputs` + `vacationBalance`; regla de saldo negativo (decisión
  12); tras `submit` / `update` / `reassign`, `notifyAssignment()` con el **cliente admin**:
  `newDerivedLink("absence_action")` → `absence_assignment_notify`.
- `src/server/absence-requests/job.ts` (+ `job.test.ts`): job `absence_requests.run` en
  `src/server/cron/jobs.ts`, **antes** de `email.drain`, con `budgetMs: 15_000`: cada minuto, el
  sweep de asignaciones sin notificar (pide hasta 50 ids, genera un link por id y los manda en
  **un** llamado a `absence_assignment_notify`, decisión 19); cuando
  `now.getUTCMinutes() % 15 === 10` (no choca con `surveys.tick`, que corre en el minuto 5),
  además `run_absence_request_jobs`. El test cubre que el sweep hace dos llamadas a la base por
  tick, no una por asignación.
- `src/lib/absence-requests.functions.ts` y, en `src/lib/absence-requests/`, `types.ts`,
  `schemas.ts`, `queries.ts` y `hooks.ts`.
- Mail (archivos que ya tocó la T3, en serie): `src/server/links/index.ts` (`LinkPurpose` +
  `absence_action`), `src/server/email/worker.ts` (`LINK_PURPOSES` y `linkUrlFor` →
  `/r/<token>`), `src/server/email/templates/catalog.ts` (plantillas es/en de los cinco kinds de
  la parte B; las de `notice` sin tipo), `src/server/email/render.ts` (los cinco `case`) y
  `src/server/email/queue.ts` (`renderContext` suma `absence_request_render_vars` para esos
  kinds, como hace con las alertas al líder), más `src/server/email/absence-request-render.ts`
  (+ test, como `leader-alert-render.ts`); tests de `worker.test.ts` y `render.test.ts`.
- Códigos de error nuevos en `src/lib/people/types.ts` (`PEOPLE_ERROR_STATUS`, 409 salvo
  `portal_disabled` 403 y `rate_limited` 429), `src/server/people/errors.ts` (regex de `P0001` en `mapDbError`, con
  su test) y textos en `src/locales/{es,en}/people.ts` (`errors.*`, solo claves nuevas):
  `request_overlap`, `notice_too_short` (anticipación menor que `min_notice_days`; no confundir
  con el modo `notice`), `below_min_days` (pedido más corto que `min_request_days`), `over_balance`, `self_approval`, `portal_disabled`,
  `too_many_pending`, `rate_limited` y, si B18 está en `main`, `blackout_blocked` (todos
  llegan como `P0001` con ese texto; nunca como `22023`, que `mapDbError` convierte en
  `invalid`). Para la cuota de mails de la
  invitación masiva (T3) hay un texto parecido en `templates.ts` (`quota_exceeded`); la T3 suma
  el suyo en `portalAdmin.ts` con el número de invitaciones que entran hoy.
- Si B18 ya está en `main`: `submit_absence_request` y `update_absence_request` llaman a
  `private.coverage_blocking_blackouts` (eso lo hace T4 en SQL); `coverage_for_request` y el
  resto de la integración son de la T6 de B18, no de B14.
- **Aceptación:**
  - `vacation-rules.test.ts` y `service.test.ts` en verde; el test del servicio comprueba que
    `absence_assignment_notify` se llama con el **cliente admin** y un hash derivado, nunca con
    datos del cliente;
  - con el portal en modo prueba, enviar una solicitud deja un mail `absence_request_pending`
    con link `/r/<token>` en el outbox; llamar a `submit_absence_request` directo (sin la app)
    también termina con mail, por el sweep del cron;
  - todas las server functions del colaborador y del aprobador responden 403 a un miembro sin
    vínculo, y las de RRHH responden 403 sin `absences:view`;
  - con `allow_negative_balance = false`, pedir más que lo disponible responde `over_balance`;
  - un aprobador sin mail laboral pero con cuenta recibe el mail sin link; el mail de un aviso
    de enfermedad al jefe no nombra el tipo (test de render);
  - `catalogs.test.ts` (paridad es/en) en verde con las claves nuevas de `people.ts`.

**T6. Página pública de aprobación `/r/$token` — esfuerzo alto (no bajar; flujo público)**
(después de T5)

- `src/server/absence-requests/public.ts` (+ `public.test.ts`) con el patrón de
  `src/server/buddy/public.ts`: token que no sea base64url de 43 caracteres → `invalid` sin tocar
  la base; solo `sha256(token)` viaja; misma respuesta para todo lo inválido; nunca se loguean
  tokens ni hashes.
- `src/lib/absence-requests-public.functions.ts`: `resolveAbsenceActionFn` (GET, **sin efectos**)
  y `decideAbsenceActionFn` (POST; aplica el CSRF global).
- `src/routes/r.$token.tsx` + `src/routeTree.gen.ts`: resumen (sin notas, "tiene notas: sí"),
  saldo con pendientes, avisos, quién más del equipo falta **en las fechas pedidas** (decisión
  18), botones Aprobar / Rechazar (rechazo con comentario obligatorio), confirmación si excede el
  saldo, pantalla final. Meta `noindex` y `referrer: no-referrer` (como `k.$token.tsx`), logo con
  `referrerPolicy="no-referrer"`, sin datos de la empresa más allá del nombre y el logo.
- `src/security-headers.ts` (+ `security-headers.test.ts`): sumar `r` a `TOKEN_PATH`, así la
  respuesta lleva `Referrer-Policy: no-referrer`.
- i18n: `src/locales/{es,en}/absenceAction.ts`.
- **Aceptación:**
  - abrir el link (GET, o un `fetch` como el de un antivirus) no cambia nada en la base;
  - aprobar y rechazar funcionan una vez; la segunda vez, un token inventado, un link vencido o
    uno de una asignación escalada muestran la misma pantalla "Esta solicitud ya se resolvió o el
    link venció";
  - superar el rate limit muestra "probá en unos minutos";
  - en un celular (375 px) se lee y se decide sin scroll horizontal; error de red con
    "reintentar"; textos es/en según el idioma de la empresa;
  - `security-headers.test.ts` cubre `/r/<token>` con `no-referrer`;
  - `public.test.ts` cubre el rechazo sin tocar la base y que el GET nunca llama a
    `absence_action_decide`.

**T7. Pantallas del portal — esfuerzo medio** (después de T6, por las rutas)

- `src/routes/portal.index.tsx` (reemplaza el placeholder): saldo del año (derecho, usado,
  pendiente, disponible), próximas ausencias, botones "Pedir vacaciones" y "Avisar una ausencia".
- `src/routes/portal.requests.tsx`: mis solicitudes (filtro por año y estado), diálogo de nueva o
  edición con tipo, fechas, medio día, notas con el aviso de salud, comprobante (si
  `portal_proofs` y el tipo lo pide), vista previa de días, saldo después y avisos; retirar y
  cancelar. Si el tipo tiene `min_request_days`, el diálogo muestra el mínimo, deshabilita
  "Enviar" con menos días y, si el disponible es menor que el mínimo, el mensaje para pedírselos
  a RRHH (decisión 8).
- `src/routes/portal.team.tsx` (solo si tengo reportes, asignaciones o delegación): "Por
  aprobar" con el panel de contexto y decisión en un click; calendario del mes del equipo
  (aprobadas y pendientes, sin tipo); delegación con buscador.
- Componentes **nuevos** en `src/components/portal/` para estas tres pantallas (no tocar los de
  la T3: `portal-access-card.tsx`, `bulk-invite-dialog.tsx`, `member-employee-link.tsx`) y
  `src/routeTree.gen.ts`.
- `src/routes/portal.tsx` (layout de la T2): entrada "Mi equipo" con el contador "Por aprobar"
  (decisión 28), visible solo con reportes, asignaciones o delegación.
- i18n: `src/locales/{es,en}/absenceRequests.ts` y claves nuevas en `portal`.
- **Aceptación:**
  - en un celular (375 px de ancho) se pide, se edita, se retira y se cancela sin scroll
    horizontal;
  - estados vacíos y de error traducidos (es/en): autoservicio apagado ("tu empresa todavía no
    habilitó los pedidos", se ve el saldo y no el botón), sin tipos habilitados, sin jefe ("tu
    pedido va a RRHH"), saldo no calculable (`upcoming_hire`), sin solicitudes, error de red con
    reintentar, y los errores `over_balance`, `request_overlap`, `notice_too_short`,
    `too_many_pending`, `rate_limited` y `stale_version` con su texto;
  - la vista previa muestra los días, el saldo después y los avisos de la decisión 13, iguales a
    los que ve el aprobador;
  - "Mi equipo" no aparece para quien no tiene reportes, asignaciones ni delegación, y la
    decisión en un click actualiza la lista sin recargar;
  - sin errores en la consola, probado como empleado de portal, como líder de portal y como
    miembro vinculado.

**T8. Pantallas de RRHH — esfuerzo medio** (después de T5; en paralelo con T6 y T7)

- `src/components/absence-requests/hr-requests-tab.tsx`: pestaña "Solicitudes" en
  `src/routes/dashboard.absences.tsx` (filtros por estado, tipo, área y aprobador; contador de la
  cola de RRHH; detalle con historial de asignaciones, notas, "tiene comprobante"; aprobar,
  rechazar, reasignar y cancelar con override; marcas "decidida por mail" y "cuenta creada hace
  menos de 7 días", decisión 21).
- `src/components/settings/absence-requests-section.tsx` en `src/routes/dashboard.settings.tsx`:
  los campos de la decisión 29 (`portal_proofs` deshabilitado con la nota legal) y la lista de
  delegaciones vigentes con alta para cualquier líder.
- `src/components/settings/absence-types-section.tsx`: campos `self_service`,
  `min_notice_days` y `min_request_days` ("Mínimo de días por pedido", deshabilitado en modo
  `notice`, con la nota del art. 154 sobre tramos de 7 días), con la explicación de cada modo.
- `src/components/absences/absence-dialog.tsx` (diálogo de RRHH de B13) y
  `src/lib/absences/vacation-balance.ts`: aviso de mínimo en el formulario y en el popup de
  confirmación de #54, con una función pura `checkAgainstMinimum` y su test (decisión 8).
- `src/components/absences/record-absences.tsx` (pestaña de ausencias del legajo, o de la ficha
  de B22): bloque "Solicitudes" con las de esa persona (pendientes y resueltas, con estado y
  aprobador), y en cada ausencia que vino de una solicitud, la marca "pedida por el colaborador".
- i18n: `src/locales/{es,en}/absenceRequestsHr.ts` (namespace propio para no chocar con T7).
- **Campana de avisos:** hoy el cliente solo muestra `preboarding_submitted`
  (`ORG_NOTIFICATION_KINDS` en `src/lib/files/types.ts`, `toOrgNotificationRow` en
  `src/lib/files/mapping.ts` y `serverNotif` en `src/components/notifications-popover.tsx`).
  B14 es el primero del orden recomendado que suma kinds, así que **generaliza** el cliente
  (mapa por kind con texto, ícono y ruta, y kinds desconocidos ignorados sin romper) y suma
  `absence_request_hr` y `absence_notice` (sin tipo de ausencia). B15 (T7) y B20 (T14) solo
  agregan entradas a ese mapa; si alguno se mergea antes, generaliza él y B14 suma lo suyo.
- **Aceptación:**
  - con `absences:edit` se ve la cola, se aprueba, se rechaza, se reasigna y se cancela, y cada
    acción queda con `hr_override` en `audit_log`; con `absences:view` se ve todo sin botones;
    sin `absences:view` la pestaña no aparece y las server functions responden 403;
  - cambiar `self_service` de un tipo se refleja en el portal; intentar `notice` en un tipo que
    descuenta saldo muestra el error traducido;
  - cargar una ausencia desde el diálogo de RRHH encima de una solicitud pendiente muestra el
    texto de `request_overlap` (no "falló");
  - estados vacíos (sin solicitudes, cola de RRHH vacía) y de error traducidos;
  - sin errores en la consola con los tres perfiles del brief.

### T12. Integración con B18 — no es tarea de B14

La integración con la cobertura es siempre de la **T6 de B18** (decisión 30 de B18). Con el orden
recomendado (B14 antes que B18) corre dentro de la rama de B18. Si B18 se mergea antes, B14 solo
conecta `private.coverage_blocking_blackouts` en su T4, y la T6 de B18 corre después del merge de
B14 como seguimiento en `feat/b18-coverage-b14`, con sus archivos y su migración
(`20270105000100_coverage_requests.sql`). Esa T6 edita `portal.team.tsx`,
`hr-requests-tab.tsx` y `portal.requests.tsx`, que son de T7 y T8: por eso va después del merge
de B14 y nunca en paralelo.

### T9. Prueba de punta a punta — esfuerzo medio

Con el mail de B4 en modo prueba y la empresa de demo: invitar a dos empleados al portal (uno
líder del otro) y vincular a un miembro de RRHH; el empleado pide 5 días de vacaciones en julio
(ver los avisos de temporada y de tramo) y el líder aprueba desde el mail sin iniciar sesión
(abrir el link dos veces: la segunda dice "ya resuelta"); pedir otra y aprobar desde
`/portal/team`; rechazar una con comentario; avisar una enfermedad y verla como "Ausente" en
Inicio para un usuario sin `absences:view` y con tipo para RRHH; delegar y ver el ruteo; forzar
el cron con fecha simulada y ver el recordatorio y la escalación; RRHH reasigna y anula; el
empleado pasa a `exited` y pierde el portal (y su pendiente queda anulada en la siguiente
corrida del job, cada 15 minutos; forzarla con `cron:tick`).
Además: el mail del aviso de enfermedad al jefe no nombra el tipo; un líder sin mail laboral
recibe el mail sin link en el mail de su cuenta; cada acción de la cuenta de portal sin
membresía aparece en `audit_log`; todo el recorrido del colaborador y del aprobador en 375 px y
en inglés. Con los tres perfiles del brief más el empleado de portal y el líder de portal.

### T10. Revisión de seguridad — dos agentes en paralelo, esfuerzo alto (no bajar)

- **Enfoque 1, datos, permisos y portal:** que una cuenta de portal no lea nada por las políticas
  existentes (todas las tablas, vistas y RPCs con `p_org`); IDOR en ids de solicitud, empleado,
  asignación y delegación; un empleado que se aprueba solo (con override, con vínculo de
  miembro, con mail laboral igual al de la cuenta); un aprobador viejo después de escalar o
  reasignar; delegación hacia uno mismo o hacia un `exited`; fuga del tipo en avisos de salud al
  líder; comprobante visible sin `records:view`; notas en mails, `audit_log` o logs; confusión de
  cookies `huma-org` / `huma-portal-org` entre empresas; cuenta revocada o `exited` con sesión
  abierta; `vacation_balance_inputs` y `portal_delegate_candidates` como fuente de datos de
  terceros (y su rate limit); que `private.write_portal_audit` no deje escribir en `audit_log`
  de una empresa donde el que llama no tiene cuenta viva ni membresía; el trigger de `exited`
  (revoca de verdad y no revive con un reingreso); `portal_invitations` sin `token_hash` ni
  `token_nonce` legibles; usuarios solo de portal que sobreviven al borrado de la empresa; el
  riesgo residual de `records:edit` (decisión 21: cambiar mails o invitar a un mail propio para
  hacerse pasar por el jefe), documentado con sus mitigaciones; owner/admin vinculado que aprueba
  desde el portal sin el MFA obligatorio (decisión 33).
- **Enfoque 2, links, mails y cron:** que ningún camino deje al solicitante fijar el `token_hash`
  de un link de acción; tokens (derivación, solo hash, un uso, atados a la asignación,
  vencimiento); GET sin efectos; rate limit; misma respuesta para inválidos; CSRF del POST; open
  redirect; idempotencia del sweep y de las escalaciones (dos ticks a la vez); zona horaria;
  duplicados por reintentos; inyección en plantillas (nombres con HTML, saltos de línea en
  asuntos, comentarios del aprobador); mail de acción a un mail personal; volumen (empresa grande
  con muchas pendientes el mismo día dentro del presupuesto del cron y de los subrequests de
  Workers); invitación al portal reenviada a otro mail por RRHH (riesgo residual a documentar,
  como en B6); el token de `/r/` viaja en la query del GET de `/_serverFn/` (igual que `/k` y
  `/sign`): confirmar que Workers Logs / Logpush no guardan la URL completa; un antivirus de mail
  que renderiza la página y aprieta botones (detonación en sandbox) aprobaría con un click:
  documentarlo como riesgo residual o pedir una confirmación extra al aprobar; mails con link
  que caen en `suppressed` / `quota` sin romper la decisión.

### T11. Cierre — coordinador

Checks, `db reset` + `test db` + `db lint`, actualizar `docs/DATA.md` (tablas nuevas, estados,
ruteo) y `docs/AUTH.md` (cuentas de portal, `huma-portal-org`, aceptación), anotar en
`PENDIENTES-USUARIO.md` que `/portal`, `/auth/accept-portal` y `/r/*` quedan detrás de Access
hasta B10 D (sin bypass de `/_serverFn/`), que invitar al portal a una empresa de más de ~80
personas necesita el plan pago de Resend y que el sweep del cron cuenta con Workers Paid
(verificar los dos), y el riesgo residual de `records:edit` (decisión 21); PR, merge y smoke
test en staging.

### Paralelismo y esfuerzo (resumen)

| Tarea | Esfuerzo  | Depende de | En paralelo con | Agrega rutas |
| ----- | --------- | ---------- | --------------- | ------------ |
| T0    | alto      | —          | —               | no           |
| T1    | alto      | T0         | —               | no           |
| T2    | alto      | T1         | T4              | sí           |
| T3    | medio     | T2         | T4              | no           |
| T4    | alto      | T1         | T2, T3          | no           |
| T5    | alto      | T3, T4     | —               | no           |
| T6    | alto      | T5         | T8              | sí           |
| T7    | medio     | T6         | T8              | sí           |
| T8    | medio     | T5         | T6, T7          | no           |
| T9    | medio     | T7, T8     | —               | no           |
| T10   | alto (×2) | T9         | —               | no           |

## Verificación (smoke test en staging, después del merge)

1. Migraciones aplicadas (`employee_accounts`, `absence_requests` y las demás tablas existen, con
   RLS forzado; `supabase db lint` limpio).
2. Con Access todavía puesto: invitar al portal a una casilla de prueba autorizada en Access,
   aceptar, pedir vacaciones y aprobar desde el mail y desde `/portal/team`.
3. Ver en el outbox los mails con sus claves idempotentes y que ninguno tenga `params` con notas.
4. Forzar un tick del cron (`scripts/cron-tick.ts`) y ver el sweep de notificaciones.
5. `audit_log`: cada transición con actor, `via` e IP, sin notas, incluidas las de la cuenta de
   portal sin membresía.
6. Las funciones redefinidas en staging son las de B14 (`pg_get_functiondef` de
   `email_render_context`, `create_absence` y `upsert_absence_type` contienen lo de B14 y lo de
   cualquier bloque mergeado antes): confirma que la regla de orden se respetó.

## Datos existentes y vuelta atrás

- **Empresas existentes:** sin fila en `absence_request_settings` el autoservicio está apagado;
  las ausencias viejas quedan con `request_id` null; la semilla solo cambia `self_service` de los
  tipos sembrados (condicional, decisión 8). Nada cambia para RRHH hasta que alguien encienda el
  autoservicio, salvo que `create_absence` / `update_absence` rechazan cargar encima de una
  solicitud pendiente (que no existe mientras esté apagado).
- **Apagar sin desplegar:** `enabled = false` corta pedidos nuevos; las pendientes se siguen
  pudiendo decidir (app, mail y RRHH) y el job solo limpia (decisión 23). `email_actions = false`
  corta los links por mail. Para la parte A, RRHH revoca cuentas.
- **Volver a una versión anterior del código:** las migraciones no se revierten. El código viejo
  sigue funcionando sobre el esquema nuevo (lee `absences` igual); lo único visible es que el
  diálogo viejo de RRHH mostraría "falló" ante `request_overlap`. Si hiciera falta sacar las RPCs
  de B14, va en una migración nueva hacia adelante, nunca editando las aplicadas.

## Dependencias con otros bloques

- **B10 parte D (salida de Access):** el portal, `/auth/accept-portal` y `/r/*` no sirven a
  empleados ni líderes reales mientras staging y producción estén detrás de Cloudflare Access:
  las páginas usan server functions (`/_serverFn/*`) y la regla del repo es no abrirles bypass
  (mismo caso que el preboarding, las encuestas y la firma). Hasta entonces se prueba con
  casillas autorizadas en Access. Agregar las tres rutas a la lista de B10 D, paso 7 (hoy nombra
  `/`, `/auth/*`, `/preboarding/*`, `/s/*`, `/api/webhooks/*` y `/_serverFn/*`; `/auth/*` ya
  cubre la aceptación). La nota de B6 en `PENDIENTES-USUARIO.md` sobre `/sign/*` pide
  **protegerla** con Access como `/s` y `/preboarding`, no un bypass: no hay conflicto. Staging
  conserva Access aun después de B10 D (paso 7), así que ahí el portal siempre se prueba con
  casillas autorizadas.
- **B21 (passkeys y SSO):** la cuenta de portal entra con mail y contraseña en B14; B21 suma
  passkeys, Google/Microsoft y SSO sobre la misma `employee_accounts` (B21 descarta el link
  mágico; ofrece un código por mail opcional) (con SSO, el alta automática por
  mail laboral sería un `origin` nuevo, `sso`). B14 no tiene que asumir "solo contraseña" fuera
  de `auth.accept-portal.tsx`. Si B21 se ejecuta antes, su T0 y la de B14 unifican el modelo de
  cuentas de empleado. Cruces que fija `B21-passkeys-sso.md`:
  - **Login:** si B21 ya está en `main`, la regla "sin membresías **ni** cuentas de portal →
    `no_access`" y el destino `/dashboard` o `/portal` van en `finishSignIn` (no en `login()`);
    las dos tocan `src/server/auth/actions.ts` y no corren en paralelo.
  - **Aceptar sin contraseña:** el intent `accept_portal` de `startOAuthFn` lo suma la parte que
    entre segunda.
  - **SSO obligatorio:** la parte que entre segunda suma `private.sso_satisfied(org)` a
    `private.current_employee` (o a las RPCs del portal), con su test.
  - **Precreados de B21 (decisión 20):** el janitor de B21 (`auth_stale_placeholders`,
    `auth_placeholder_for_email`) tiene que excluir a quien tenga una cuenta de portal; si no,
    borra empleados del portal. Lo suma la parte que entre segunda.
  - **Pre-toma de cuenta (decisión 21 bis de B21):** si RRHH puede copiar el link de la
    invitación de portal, la regla del callback de B21 (reset al vincular una identidad nueva)
    aplica igual al intent `accept_portal`.
- **Regla de orden de migraciones (B17, B20 y cualquiera con timestamp posterior):** ni B15 ni
  B16 redefinen `email_render_context` (B16 mezcla sus variables con
  `email_template_render_extras`; B15 usa el patrón de B13 C). B17 redefine
  `upsert_absence_type` y `add_absence_balance_adjustment`, y B20 recrea los dos checks del
  outbox. Si alguno se mergea antes que B14, aplica la regla del modelo de datos (y la general
  de `docs/plan/README.md`): B14 mueve sus redefiniciones a un timestamp posterior y parte del
  cuerpo de ese bloque. Con el orden recomendado, B20 va después de B14 y copia sus checks.
- **B22 (unificación de Legajos y Nómina):** B22 reemplaza Legajos y Nómina por
  `/dashboard/people` y la ficha `/dashboard/people/$employeeId` con un registro de pestañas
  (`src/lib/person/tabs.ts`) y acciones de cabecera (`src/components/person/person-actions.tsx`).
  B14 **no suma pestaña propia**: las solicitudes de una persona se ven en la pestaña `absences`
  que ya envuelve `record-absences.tsx` (T8 suma ahí el bloque "Solicitudes"), y el acceso al
  portal es una tarjeta del Resumen más una acción de cabecera. Los componentes de T3 son
  autocontenidos a propósito: cambia el montaje, no la lógica. No ejecutar T3 ni T8 en paralelo
  con la tarea de B22 que reescribe `dashboard.records.tsx`, `dashboard.payroll.tsx`,
  `person-actions.tsx` o la pestaña de ausencias; el coordinador serializa.
- **B17 (feriados y convenios; orden recomendado: B17 antes que B14):** lo fija
  `B17-feriados-convenios.md` (T5b y "Dependencias"):
  - **Ninguna migración `20270101…` usa objetos de B17** (`private.org_days_off`,
    `counts_as_worked`, `kind`): en `db reset` corren antes que las de B17.
  - `private.add_business_days(p_org, p_from, p_n)` ya lleva `p_org` en este plan; los feriados
    los suma una redefinición del cuerpo con la misma firma.
  - Lo que hace que B14 cuente feriados (`add_business_days`, el aviso "lunes o el siguiente
    hábil" si está en SQL, las claves nuevas de `vacation_balance_inputs`) y la versión final de
    `upsert_absence_type` (con `selfService`, `minNoticeDays` **y** `countsAsWorked`) van siempre
    en `20270104002000_b14_holidays_balance.sql`, que escribe el bloque que se mergea segundo.
    **Si B17 ya está en `main`, la escribe la T4 de B14** (el coordinador le habilita ese nombre
    fuera de su prefijo), con los tests de la T5b de B17; si B14 va primero, la escribe la T5b
    de B17.
  - Con B17 en `main`, el portal usa `vacationLedger`, `buildTimeOffContext` y la vista previa
    de B17 en lugar de `vacationBalance` de B13 (T5 y T7).
  - B17 no siembra tipos de ausencia: el modo de autoservicio de los tipos lo define solo B14
    (`self_service`).
- **B18 (mapa de cobertura del equipo):** `B18-cobertura-equipo.md` (decisión 30) ya cuenta con
  el modelo de B14: `employee_accounts`, `private.current_employee`, `absence_requests` con
  estos estados, `absence_request_assignments` y `requirePortal`. Lo que se cruza:
  - **Bloqueo por fechas clave:** `submit_absence_request` y `update_absence_request` tienen que
    llamar a `private.coverage_blocking_blackouts` (`P0001 'blackout_blocked'`). Si B18 se
    mergea primero, lo hace la T4 de B14; si B14 va primero (orden recomendado), lo conecta la
    T6a de B18. Todo lo demás (`pending` en la grilla, `coverage_for_request`,
    `coverage_request_notice`, mapeo del error e inserciones de UI) es siempre de la T6 de B18
    (ver T12).
  - **Contexto del aprobador:** B14 da una lista mínima de "quién más falta" y un calendario del
    mes en `/portal/team`; B18 suma `coverage_for_request(p_org, p_request)`, que lo puede llamar
    el aprobador vigente (`current_employee` = `approver_employee_id` de la asignación abierta).
    Los nombres de columna y de función de esta sección no se pueden cambiar sin avisar a B18.
  - **Página `/r/$token`:** sin cobertura en v1 (B18 lo decidió así); a lo sumo un link "Ver
    cobertura en HUMA".
- **B19 (legajo con línea de tiempo):** las transiciones quedan en `audit_log`
  (`absence_request.submitted|approved|rejected|withdrawn|cancelled|escalated|reassigned`,
  `absence_delegation.*`, `portal_invitation.*`, `employee_account.*`) con ids y fechas; B19 las
  puede mostrar respetando que el tipo de un aviso de salud solo se ve con `absences:view`.
- **B20 (pulsos de onboarding y buddy automático):** si los pulsos se responden dentro de la app,
  usan la parte A (cuenta de portal); si B20 va antes, puede seguir con links públicos como B5.
- **B15 (recibos con firma masiva) y B16 (plantillas con PDF y firma):** un "Mis recibos" o "Mis
  documentos" en el portal depende de la parte A. Opcional a futuro: al aprobar vacaciones,
  generar con una plantilla de B16 la notificación escrita del art. 154 y mandarla a firmar.
- **B7 (cobros):** se cobra por empleado activo, no por cuenta; las cuentas de portal no son
  asientos. Cuando B7 haga la cuota de mails por plan (`private.email_daily_cap`), la reserva de
  100 de la decisión 2 se recalcula sobre ese tope. B15 también redefine `email_daily_cap` (500
  **más** los `signature_*` del día de la empresa): no cambia la reserva de B14, porque los
  mails del portal no son de firma.
- **Costos de proveedores (verificar):** plan pago de Resend para invitar empresas grandes
  (decisión 2) y Workers Paid para el cron (decisión 19); los dos ya figuran como pendientes en
  `PENDIENTES-USUARIO.md` y B10.

## Decisiones tuyas

| Decisión                                                                                                            | Por defecto si no decidís                                                                |
| ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Acceso del colaborador: cuenta de portal sin membresía (recomendado) o rol nuevo de miembro                         | Cuenta de portal (decisión 1)                                                            |
| ¿Aprobar desde el mail sin iniciar sesión?                                                                          | Sí, link de un solo uso por 7 días, apagable por empresa (decisión 18)                   |
| ¿El colaborador puede cancelar vacaciones aprobadas que no empezaron?                                               | Sí, con aviso al aprobador (decisión 11)                                                 |
| ¿Puede pedir más días que su saldo?                                                                                 | No; RRHH o el aprobador pueden aprobar igual con confirmación (decisión 12)              |
| Días hábiles para escalar y hasta dónde                                                                             | 3 días, jefe del jefe y después RRHH, con un recordatorio antes (decisión 23)            |
| Mínimo de días por pedido configurable por tipo (pedido tuyo): ¿bloquea en el portal y solo avisa a RRHH?           | Sí; por defecto 0 (sin mínimo) en todas las empresas (decisión 8)                        |
| Enfermedad y licencia parental como "aviso" sin aprobación                                                          | Sí (decisión 8)                                                                          |
| Casilla única de RRHH para la cola                                                                                  | Ninguna: solo notificación en la app (decisión 17)                                       |
| ¿La aprobación en HUMA (mail + registro) sirve como comunicación escrita del art. 154 (30 días)? Con tu abogado     | Se muestra como aviso al aprobador, sin validez legal asumida (decisión 13)              |
| Vigencia de la Ley 27.802 (hubo una cautelar que suspendió artículos) y tramos de 7 días, con tu abogado            | Avisos activados pero que no bloquean (decisión 13)                                      |
| Texto sobre comprobantes médicos (ahora con diagnóstico), con tu abogado                                            | Bloquea `portal_proofs` (decisión 25)                                                    |
| ¿Vincular miembros con su legajo automáticamente por mail laboral?                                                  | No: se sugiere y lo confirma un admin (decisión 3)                                       |
| ¿MFA obligatorio para cuentas de portal?                                                                            | No en v1; si la persona tiene TOTP se le pide (decisión 6); passkeys en B21              |
| ¿Invitar al portal a un mail personal cuando no hay mail laboral?                                                   | Sí, pero solo a un mail cargado en el legajo; para otro, se edita el legajo (decisión 2) |
| ¿Borrar de Auth a los usuarios solo de portal que quedaron sin acceso? (Ley 25.326)                                 | Sí, a los 90 días, con un job diario (decisiones 5 y T3)                                 |
| En el link por mail, ¿mostrar notas y equipo completo?                                                              | No: sin notas y solo quién falta en esas fechas; el resto en el portal (decisión 18)     |
| Reserva de cuota diaria de mails para avisos automáticos al invitar en masa                                         | 100 de 500 (decisión 2)                                                                  |
| Plan pago de Resend (100 mails por día en el gratis, para toda la plataforma) y Workers Paid                        | Pendientes: sin Resend pago, invitar al portal de a ~80 por día (verificar)              |
| Aprobador sin mail laboral pero con cuenta: ¿avisarle al mail de su cuenta (puede ser personal) sin link de acción? | Sí, solo el aviso con un botón al portal; el link que aprueba nunca (decisión 27)        |
| Antivirus de mail que "aprieta" botones: ¿confirmación extra al aprobar desde el link?                              | No en v1; queda como riesgo residual documentado (T10)                                   |

## Fuera de alcance

Cadenas de aprobación de más de un nivel (dos firmas), aprobación por horas (solo días y medios
días), pedido de cancelación que requiera aprobación, app nativa y notificaciones push, avisos por
WhatsApp o Slack, sincronización con Google o Microsoft Calendar (B8), integración con
liquidación de sueldos, días por convenio colectivo y licencias especiales del art. 158 (B17),
francos compensatorios y bancos de horas, descarga del comprobante por el propio colaborador,
bandeja de notificaciones para colaboradores, ingreso sin contraseña y SSO (B21), notificación
escrita de vacaciones en PDF firmada (B16, opcional).

## Fuentes

Para sumar a `fuentes-externas.md` cuando el coordinador lo actualice. Todo lo de la Ley 27.802
está marcado **verificar**: del texto oficial se leyó la primera parte (unos 100.000 de 235.000
caracteres) a través de un resumen automático, no artículo por artículo, y las notas de prensa
mencionan una cautelar entre marzo y abril de 2026.

- Ley 27.802 de Modernización Laboral, texto original (art. 41, nuevo art. 154 LCT: período 1/10
  al 30/4, se puede pactar fuera, aviso escrito de 30 días salvo otro sistema por convenio,
  tramos no menores a 7 días; art. 44, nuevo art. 209: aviso de enfermedad en la primera
  jornada; art. 45, nuevo art. 210: certificado con diagnóstico, tratamiento y días de reposo,
  firmado digitalmente por plataformas de la Ley 27.553):
  <https://www.argentina.gob.ar/normativa/nacional/norma-423680/texto>

Las siguientes son notas periodísticas que aparecieron como resultado de búsqueda y **no se
leyeron completas**; sirven de pista, no de fuente:

- Promulgación y vigencia desde el 6/3/2026 (Decreto 137/2026), Infobae:
  <https://www.infobae.com/politica/2026/03/06/el-gobierno-promulgo-la-ley-de-modernizacion-laboral-a-una-semana-de-su-aprobacion-en-el-senado/>

- Vacaciones fraccionadas tras la reforma, El Cronista:
  <https://www.cronista.com/economia-politica/vacaciones-fraccionadas-que-cambio-con-la-reforma-laboral-y-como-funciona-el-nuevo-regimen/>
- Qué mantiene y qué cambió en vacaciones (según el resumen de la búsqueda, menciona una
  cautelar entre marzo y abril de 2026 y que los artículos volvieron a regir desde el 23/4),
  iProfesional:
  <https://www.iprofesional.com/legales/463910-reforma-laboral-vacaciones-que-mantiene-y-que-cambio-plazos-pago>
- Guía de la Ley 27.802 y cambios en la LCT, elDial:
  <https://novedades.eldial.com/2026/04/ley-27802-guia-didactica-de-la-reforma.html>
- Art. 151 LCT (las vacaciones empiezan en lunes o el siguiente hábil): no lo cambió la Ley
  27.802 según el texto oficial leído (no figura entre los artículos reemplazados). **Verificar**
  contra el texto consolidado de la LCT en InfoLEG.
