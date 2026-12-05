# B4 — Diseño congelado: mail transaccional, cola y cron

Contrato de la T0 de [`docs/plan/B4-mail.md`](./plan/B4-mail.md). Las tareas T1 a T12 lo siguen
al pie de la letra; si algo no cierra contra el código, se describe en el reporte de la tarea y
no se improvisa. Gana sobre el borrador "Contrato de datos" del plan donde difieren (los desvíos
están marcados **[desvío]** con su motivo).

Relevado sobre `feat/b4-mail` = `main` en `1f9aa0d` (B9, B10 A y B11 ya mergeados). Última
migración existente: `20261210000000_admin_settings.sql`; último test pgTAP: `20_catalog`.

## 0. Decisiones de entrada (tomadas sin el usuario, según el plan)

| Tema                    | Valor congelado                                                                                                                                                                                                                                      |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Proveedor               | **Resend** (recomendación del plan). API REST `POST https://api.resend.com/emails` con `Idempotency-Key`; webhooks firmados con Svix.                                                                                                                |
| Dominio de envío        | Subdominio de `sekai.com.ar`: **`mail.sekai.com.ar`** (variable `EMAIL_FROM_DOMAIN`, se puede cambiar sin tocar código). Remitente `"<Nombre visible> vía HUMA" <no-reply@mail.sekai.com.ar>`.                                                       |
| Selección de transporte | Transporte de Resend **solo si `EMAIL_API_KEY` y `EMAIL_FROM_DOMAIN` están definidos**; si falta cualquiera, transporte de desarrollo (Mailpit o log). Hoy no hay API key: todos los ambientes usan el de desarrollo hasta que el usuario la cargue. |
| Cuenta, DNS, Access     | Pasos del usuario: [`PENDIENTES-USUARIO.md`](./plan/PENDIENTES-USUARIO.md#b4--mail-transaccional).                                                                                                                                                   |
| Ramas                   | **[desvío]** El coordinador junta todo B4 en una rama (`feat/b4-mail`) que se mergea a `develop` como bloque, no un PR por tarea. Consecuencia: T1 a T8 se prueban localmente y en staging solo después del merge a `main`.                          |

## 1. Pruebas de concepto (T0)

Hechas en una copia descartable del repo (worktree en el scratchpad, ya borrado). Nada de esto
queda en la rama; el código de las pruebas está en el Apéndice A.

| #   | Prueba                                      | Resultado                                            | Evidencia                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --- | ------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Cron con `scheduledTasks` de Nitro          | **Sí en local (workerd). No verificado en staging.** | Con `experimental.tasks` + `scheduledTasks: {"* * * * *": [...]}` el build genera en `.output/server/wrangler.json` `"triggers": {"crons": ["* * * * *"]}` **en el nivel superior**; `env.staging` no redefine `triggers` (lo hereda, según wrangler). `wrangler dev --env staging --test-scheduled` + `GET /cdn-cgi/handler/scheduled` → 3 de 3 ejecuciones con `POC_CRON_TICK ... waitUntil=true env=true` (el task ve `process.env` de los secrets y `waitUntil`). Llamada directa a `default.scheduled()` del build desde Bun: también corre. |
| 1b  | Limitación local                            | Conocida, no afecta producción                       | Con el binding `ASSETS` en el config, `wrangler dev` 4.84 falla con `DataCloneError: Could not serialize object of type "ScheduledController"` **antes** de entrar al handler. Se reproduce igual con un Worker mínimo de 5 líneas con assets (sin Nitro): es del proxy de assets de `wrangler dev`. Para probar el cron en local hay que sacar `assets` de una copia del `wrangler.json` (ver §7.4). No se afirma nada de producción a partir de esto.                                                                                           |
| 2   | Ruta de servidor para webhooks              | **Sí**                                               | `src/routes/api.webhooks.email.ts` con `server.handlers.POST`: `request.text()` devuelve el body byte a byte (`{"a": 1,  "b":"x"}` con los espacios). `csrfMiddleware` no la bloquea (POST sin `Origin` → 200; su filtro es `handlerType === "serverFn"`). El guard de subida de B3 **tampoco aplica** (mismo filtro): un JSON de 30 MB llegó con 200. ⇒ el webhook limita su propio body (§6). Los headers de seguridad y `no-store` sí se aplican.                                                                                              |
| 3   | `waitUntil` desde el servidor               | **Sí en workerd; no existe en `vite dev`**           | El preset `cloudflare-module` hace `req.waitUntil = ctx.waitUntil.bind(ctx)` sobre el `Request`. `getRequest()` de `@tanstack/react-start/server` devuelve ese mismo objeto (`sameReq: true`). Una promesa de 1,5 s registrada con `waitUntil` logueó `POC_WAITUNTIL_DONE` **después** de `POC_RESPONSE_RETURNED`. Probado en un handler de ruta; las server functions usan el mismo `getRequest()` (no probado por separado: lo verifica T2). En `vite dev` no hay Nitro: ni `waitUntil` ni cron (§7.3).                                         |
| 4   | Bypass de Access para `/api/webhooks/email` | **Pendiente del usuario**                            | Pasos en `PENDIENTES-USUARIO.md`. Verificación: `curl -i -X POST https://huma-staging.sekai.com.ar/api/webhooks/email` → respuesta de la app (401 `invalid_signature` una vez mergeada T2; 404 antes), y `curl -i https://huma-staging.sekai.com.ar/dashboard` → redirect a Access.                                                                                                                                                                                                                                                               |
| 5   | Dominio y proveedor                         | **Pendiente del usuario**                            | Forma de los registros en `PENDIENTES-USUARIO.md`; los valores de DKIM y return-path salen del panel de Resend.                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| —   | Mailpit como transporte de desarrollo       | **Sí**                                               | La imagen local `public.ecr.aws/supabase/mailpit:v1.31.3` acepta `POST /api/v1/send` (JSON `From`, `To`, `Subject`, `HTML`, `Text`, `Headers`) → `{"ID": ...}` y el mensaje aparece en `GET /api/v1/messages`. En el stack de Supabase la API vive en el puerto web (`local_smtp.port`, `<prefijo>24`).                                                                                                                                                                                                                                           |

**Verificación pendiente en staging (coordinador, después del primer merge a `main` con T2):**
`bunx wrangler tail huma-web-staging --format pretty` durante 5 minutos tiene que mostrar 5
eventos `scheduled` con la línea `cron.tick` de §7; o en el panel de Cloudflare → Workers →
`huma-web-staging` → Settings → Triggers, el cron `* * * * *`. Si no aparece: plan B de §7.5.
**Producción también recibe el cron** (los `triggers` están en el nivel superior): es lo
deseado, pero el despachador no hace nada mientras la cola esté vacía.

## 2. Migración

Un solo archivo: **`supabase/migrations/20261211000000_email.sql`** (T1). Tests pgTAP:
**`supabase/tests/database/21_email_rls.test.sql`**, **`22_email_rpcs.test.sql`** y
**`23_email_worker.test.sql`** (T1). Los tests 00 a 20 no se tocan y tienen que pasar sin
cambios (en particular 00 security lint, 07/08/12/16 de `issue_preboarding_link`).

### 2.1 Tipos

```sql
create type public.email_kind as enum ('invitation', 'preboarding_link', 'document_reminder',
  'preboarding_submitted', 'template', 'automation', 'lead_notification');
-- B5/B6 agregan valores con `alter type ... add value` (survey_*, signature_*).
create type public.email_status as enum ('queued', 'sending', 'sent', 'failed', 'suppressed',
  'suppressed_env');
create type public.email_recipient_type as enum ('employee', 'member', 'invitee', 'system');
-- [desvío] `invitee`: el destinatario de una invitación todavía no es miembro.
create type public.email_event_type as enum ('sent', 'delivered', 'delivery_delayed', 'bounced',
  'complained', 'failed', 'other');
create type public.email_template_kind as enum ('original', 'copy', 'huma');
create type public.email_automation_type as enum ('birthday', 'anniversary', 'first_month',
  'document_reminder', 'preboarding_submitted_hr');
create type public.email_suppression_reason as enum ('bounced', 'complained', 'manual');
create type public.lead_form as enum ('contact', 'demo');
```

### 2.2 Tablas

Todas: `enable` + `force row level security`. Solo políticas de `select` donde se indica; las
demás no tienen ninguna política (solo la service role las toca, siempre por RPC).

**`email_outbox`** — sin política (nadie lee directo; historial por RPC).

| Columna               | Tipo / constraint                                                                                                                                           |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                  | `uuid pk default gen_random_uuid()`                                                                                                                         |
| `organization_id`     | `uuid null references organizations(id) on delete cascade` (null = mail de sistema: `lead_notification`)                                                    |
| `kind`                | `email_kind not null`                                                                                                                                       |
| `template_key`        | `text null check (template_key ~ '^[a-z0-9_.-]{1,64}$')` (clave del mail de sistema o del catálogo)                                                         |
| `template_id`         | `uuid null references email_templates(id) on delete set null`                                                                                               |
| `recipient_type`      | `email_recipient_type not null`                                                                                                                             |
| `recipient_id`        | `uuid null` (employee id, user id o invitation id; null para `system`)                                                                                      |
| `to_address`          | `extensions.citext null check (to_address ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' and length(to_address) <= 254)`; null después de la purga                          |
| `params`              | `jsonb not null default '{}' check (jsonb_typeof(params) = 'object' and pg_column_size(params) <= 4096)`: solo ids y valores no sensibles; **nunca tokens** |
| `link_table`          | `text null check (link_table in ('invitations', 'preboarding_links'))`                                                                                      |
| `link_id`             | `uuid null`                                                                                                                                                 |
| `link_purpose`        | `text null check (link_purpose in ('invitation', 'preboarding'))`                                                                                           |
| `status`              | `email_status not null default 'queued'`                                                                                                                    |
| `attempts`            | `smallint not null default 0 check (attempts between 0 and 5)`                                                                                              |
| `next_attempt_at`     | `timestamptz not null default now()`                                                                                                                        |
| `locked_until`        | `timestamptz null` (lease de `sending`; si vence, se puede volver a tomar)                                                                                  |
| `provider_message_id` | `text null unique check (length(provider_message_id) <= 128)`                                                                                               |
| `last_error_code`     | `text null check (last_error_code ~ '^[a-z0-9_]{1,64}$')`                                                                                                   |
| `idempotency_key`     | `text not null unique check (length(idempotency_key) between 1 and 200)`                                                                                    |
| `created_by`          | `uuid null references auth.users(id) on delete set null`                                                                                                    |
| `created_at`          | `timestamptz not null default now()`                                                                                                                        |
| `sent_at`             | `timestamptz null`                                                                                                                                          |
| `address_purged_at`   | `timestamptz null`                                                                                                                                          |

Checks extra: `(link_table is null) = (link_id is null) and (link_id is null) = (link_purpose is null)`;
`(status = 'sent') = (sent_at is not null)`; `organization_id is not null or kind = 'lead_notification'`.
Índices: `(next_attempt_at) where status in ('queued','sending')`; `(organization_id, created_at desc)`;
`(organization_id, recipient_type, recipient_id, created_at)`; `(created_at) where to_address is not null`.

Formato de `idempotency_key` (único global; el mismo valor viaja como `Idempotency-Key` a Resend):
`invitation:<invitation_id>:<n>` (n = 1 al crear, +1 por reenvío), `preboarding:<link_id>:<n>`,
`doc_reminder:<recipient_id>:<reminded_at epoch>`, `pb_submitted:<submission_id>:<user_id>`,
`template:<uuid generado por la RPC>:<recipient_type>:<recipient_id>`,
`auto:<type>:<employee_id|recipient_id>:<fecha local yyyy-mm-dd>`, `lead:<lead_id>`.

**`email_events`** — sin política.
`id bigint generated always as identity pk`, `provider_event_id text not null unique check (length <= 128)`,
`outbox_id uuid null references email_outbox(id) on delete set null`,
`organization_id uuid null references organizations(id) on delete cascade`, `type email_event_type not null`,
`payload jsonb not null default '{}' check (pg_column_size(payload) <= 2048)` (solo `type`, `bounce.type`,
`created_at` del proveedor; sin direcciones ni asunto), `occurred_at timestamptz not null`,
`received_at timestamptz not null default now()`. Índice `(outbox_id)`.

**`email_suppressions`** — sin política; global (un rebote es de la dirección, no de la empresa).
`address extensions.citext pk` (normalizada: `lower(trim())`), `reason email_suppression_reason not null`,
`source_event_id bigint null references email_events(id) on delete set null`, `created_at timestamptz not null default now()`.

**`email_templates`** — `select` para `private.can_access(organization_id, 'templates', 'view')`.
`id uuid pk`, `organization_id uuid not null references organizations on delete cascade`,
`source_key text null check (source_key ~ '^[a-z0-9_.-]{1,64}$')` (clave del catálogo del que se copió),
`name text not null check (length(trim(name)) between 1 and 120)`, `subject text not null check (length(trim(subject)) between 1 and 200)`,
`body text not null check (length(body) between 1 and 20000)`, `kind email_template_kind not null default 'original'`,
`category text null check (length(category) <= 40)`, `archived_at timestamptz null`,
`created_by uuid null references auth.users on delete set null`, `created_at`, `updated_at timestamptz not null default now()`,
`unique (organization_id, id)`. Índice `(organization_id, archived_at, updated_at desc)`.
`subject` y `name` no pueden tener `\r` ni `\n` (check `!~ '[\r\n]'`): no hay inyección de headers.

**`email_automations`** — `select` para `private.has_role(organization_id, array['owner','admin'])`.
`organization_id uuid not null references organizations on delete cascade`, `type email_automation_type not null`,
`enabled boolean not null default false`, `template_id uuid null`,
`foreign key (organization_id, template_id) references email_templates (organization_id, id) on delete set null (template_id)`,
`send_hour_local smallint not null default 9 check (send_hour_local between 0 and 23)`,
`options jsonb not null default '{}' check (jsonb_typeof(options) = 'object' and pg_column_size(options) <= 1024)`
(`document_reminder`: `{"days": 1..30}`, default 3), `updated_by uuid null references auth.users on delete set null`,
`updated_at timestamptz not null default now()`, `primary key (organization_id, type)`.
Sin fila = desactivada (todo apagado por defecto).

**`email_member_subscriptions`** — `select` de las filas propias (`user_id = (select auth.uid())`) y para owner/admin.
`organization_id uuid not null references organizations on delete cascade`, `user_id uuid not null references auth.users on delete cascade`,
`type text not null check (type in ('preboarding_submitted'))`, `created_at`, `primary key (organization_id, user_id, type)`,
`foreign key (organization_id, user_id) references memberships (organization_id, user_id) on delete cascade`
(T1 verifica que exista ese `unique` en `memberships`; si no, FK simple y validación en la RPC).
**[desvío]** El plan dice "para los miembros con `onboarding:view` que lo activen" sin tabla: esta es la tabla.

**`public_leads`** — sin organización, sin política.
`id uuid pk`, `form lead_form not null`, `first_name text not null check (length(trim(first_name)) between 1 and 100)`,
`last_name text null check (length(last_name) <= 100)`, `email extensions.citext not null check (formato y <= 254)`,
`company text null check (<= 160)`, `country text null check (<= 80)`, `phone text null check (<= 40)`,
`plan text null check (<= 40)`, `employees text null check (<= 40)`,
`message text null check (length(message) <= 4000)`,
`extra jsonb not null default '{}' check (object y pg_column_size <= 1024)` (demo: `{"day": "yyyy-mm-dd", "slot": "morning|afternoon"}`),
`consent_at timestamptz not null`, `ip_hash text not null check (ip_hash ~ '^[0-9a-f]{64}$')`, `created_at`.
Retención: 365 días (purga).

**Columnas nuevas:**
`invitations.token_nonce text null check (token_nonce ~ '^[A-Za-z0-9_-]{22}$')` y
`preboarding_links.token_nonce text null` con el mismo check. Null = link viejo (no se puede
volver a copiar; vence solo). `invitations` tiene además `send_count smallint not null default 0`
para el `<n>` de la clave de idempotencia.

### 2.3 Helpers privados (T1)

- `private.email_normalize(text) returns text` — `lower(trim())`.
- `private.email_reserved(addr text) returns boolean` — dominio `example.com|example.net|example.org`
  o que termina en `.test`, `.invalid`, `.example`, `.localhost`, o `localhost`.
- `private.email_enqueue(p_org uuid, p_kind email_kind, p_template_key text, p_template_id uuid,
p_recipient_type email_recipient_type, p_recipient_id uuid, p_to text, p_params jsonb,
p_link_table text, p_link_id uuid, p_link_purpose text, p_idempotency_key text, p_enforce_quota boolean)
returns uuid` — normaliza la dirección; si está en `email_suppressions` inserta con
  `status = 'suppressed'`, `last_error_code = 'suppressed_address'`; si es reservada,
  `suppressed_env` / `reserved_domain`; si `p_to` es null, `failed` / `no_address`. Topes
  (decisión 8) cuando `p_enforce_quota`: por empresa `private.email_daily_cap(org)` = **500** por
  día UTC (B7 lo hace por plan) y por destinatario **20** por día; si se pasa, `raise exception
'email_quota_exceeded' using errcode = 'P0001'` para envíos iniciados por un usuario, o fila
  `suppressed` / `quota` para automatizaciones (`p_enforce_quota` = true en ambos; la RPC de
  automatizaciones captura la excepción). `on conflict (idempotency_key) do nothing` y devuelve
  el id existente.
- `private.email_backoff(attempts smallint) returns interval` — 1 min, 5 min, 30 min, 2 h, 12 h.

### 2.4 RPCs para `authenticated` (todas `security definer`, `set search_path = ''`, permiso primero, `revoke ... from public, anon`)

| Firma                                                                                                                                                                                                                                                                                                                                                                                                       | Permiso                                                                                                           | Qué hace                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `create_invitation(p_org uuid, p_email text, p_role member_role, p_permissions jsonb, p_token_hash text, p_token_nonce text, p_expires_at timestamptz, p_send boolean default true, p_ip inet default null) returns jsonb`                                                                                                                                                                                  | `has_role(owner, admin)` + regla de `canGrantRole` (solo owner otorga owner; nadie otorga un rango mayor al suyo) | Inserta la invitación (con `module_permissions` validado por `private.valid_permission_matrix` solo para leader/member), y si `p_send` encola `invitation` (`recipient_type = 'invitee'`, `link_*` a la invitación, `send_count = 1`). Audita `invitation.created`. Devuelve `{"id", "outboxId"}`. **[desvío]** El plan pedía una RPC solo para service role; hoy la invitación se inserta con el cliente del usuario, así que una RPC de `authenticated` con `has_role` es más estricta y la cubren los checks 6/7 del lint.                                                                                                                     |
| `resend_invitation(p_org uuid, p_invitation uuid, p_ip inet default null) returns uuid`                                                                                                                                                                                                                                                                                                                     | `has_role(owner, admin)`                                                                                          | Solo invitación pendiente, no vencida, con `token_nonce`. Rate limit `private.rate_limit_hit('inv_resend:'                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |                                                                                                                                                                                                                                                                                                                                                                                                  | id, 3, 86400)`→`P0001 rate_limited`. `send_count + 1`, encola, audita `invitation.resent`. |
| `issue_preboarding_link_derived(p_org uuid, p_employee uuid, p_token_hash text, p_token_nonce text, p_expires_at timestamptz, p_send boolean default false, p_ip inet default null, p_collect_sensitive boolean default false) returns jsonb`                                                                                                                                                               | igual que `issue_preboarding_link`                                                                                | Mismo cuerpo que la versión de B3 (factorizado en `private.issue_preboarding_link_core`) + guarda `token_nonce`; si `p_send` encola `preboarding_link` al `personal_email` del ingresante (`P0001 no_personal_email` si no tiene). Devuelve `{"linkId", "outboxId"}`. **[desvío]** El plan proponía agregar `p_token_nonce` a `issue_preboarding_link`; los tests 07 y 12 fijan su firma exacta `(uuid, uuid, text, timestamptz, inet, boolean)` y tienen que pasar sin cambios, y un parámetro con default crearía una sobrecarga ambigua. La función de B3 queda igual (sin nonce) hasta que un bloque posterior la saque junto con esos tests. |
| `send_preboarding_link(p_org uuid, p_link uuid, p_ip inet default null) returns uuid`                                                                                                                                                                                                                                                                                                                       | `require_access(onboarding                                                                                        | payroll, edit)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Reenvía un link vigente con nonce al mail personal. Rate limit 3/día por link.                                                                                                                                                                                                                                                                                                                   |
| `remind_document(p_org uuid, p_recipient uuid, p_ip inet default null) returns timestamptz` (misma firma, `create or replace`)                                                                                                                                                                                                                                                                              | igual que hoy                                                                                                     | Además encola `document_reminder` al `work_email` del empleado (si es null, al `personal_email`; si no hay ninguno, no encola y sigue). Clave `doc_reminder:<recipient>:<epoch>`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `send_email_template(p_org uuid, p_template uuid, p_recipients jsonb, p_params jsonb default '{}', p_ip inet default null) returns integer`                                                                                                                                                                                                                                                                 | `can_access(templates, edit)`                                                                                     | `p_recipients` = array (1 a 50) de `{"type": "employee"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | "member", "id": uuid}`; **nunca direcciones**. Cada id se busca **dentro de `p_org`** (empleado no `exited`→`work_email`, o `personal_email`si`{"usePersonal": true}`; miembro activo → mail de `auth.users`); un id ajeno → `42501`. Plantilla no archivada de la misma empresa. `p_params` solo claves permitidas (`eventDate`, `eventTitle`, `surveyId`, máx. 1 KB). Devuelve cuántos encoló. |
| `create_email_template(p_org uuid, p_fields jsonb, p_ip inet default null) returns uuid`                                                                                                                                                                                                                                                                                                                    | `can_access(templates, edit)`                                                                                     | `p_fields`: `name`, `subject`, `body`, `category`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `update_email_template(p_org uuid, p_template uuid, p_fields jsonb, p_ip inet default null) returns void`                                                                                                                                                                                                                                                                                                   | `can_access(templates, edit)`                                                                                     | Parche sobre los mismos campos; `kind` pasa a `copy` si era `huma`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `archive_email_template(p_org uuid, p_template uuid, p_archived boolean, p_ip inet default null) returns void`                                                                                                                                                                                                                                                                                              | `can_access(templates, edit)`                                                                                     |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `copy_email_template(p_org uuid, p_source_key text, p_fields jsonb, p_ip inet default null) returns uuid`                                                                                                                                                                                                                                                                                                   | `can_access(templates, edit)`                                                                                     | Copia del catálogo (el catálogo vive en código, T5): guarda `source_key` y `kind = 'huma'` o `'original'` según la clave.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `list_email_outbox(p_org uuid, p_limit integer default 50, p_before timestamptz default null) returns table (id uuid, kind email_kind, template_key text, template_name text, recipient_type email_recipient_type, recipient_id uuid, recipient_name text, to_address text, status email_status, attempts smallint, last_error_code text, created_at timestamptz, sent_at timestamptz, suppressed boolean)` | `has_role(owner, admin)`                                                                                          | Historial sin cuerpo ni params. `suppressed` = la dirección está en `email_suppressions` (la pantalla lo muestra). Máx. 200.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `save_email_automation(p_org uuid, p_type email_automation_type, p_patch jsonb, p_ip inet default null) returns void`                                                                                                                                                                                                                                                                                       | `has_role(owner, admin)`                                                                                          | Upsert de `enabled`, `template_id` (de la misma empresa), `send_hour_local`, `options`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `set_email_subscription(p_org uuid, p_type text, p_enabled boolean) returns void`                                                                                                                                                                                                                                                                                                                           | `can_access(onboarding, view)`                                                                                    | Alta/baja propia.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

Todas las de arriba tienen `p_org` y las prueba el probe dinámico del check 7 del lint: con
todos los argumentos en null salvo `p_org` tienen que dar `42501` **antes** de validar
argumentos (permiso primero). Si alguna no puede, T1 la agrega a `sec_probe_cases` justificando
en su propio test (no se edita el 00; si hace falta, se describe en el reporte).

### 2.5 RPCs públicas cambiadas (misma firma)

- `preboarding_submit(text, jsonb, jsonb, inet)`: además de la notificación de B3, si la empresa
  tiene `preboarding_submitted_hr` activa, encola `preboarding_submitted` a cada miembro activo
  suscripto (`email_member_subscriptions`) que siga teniendo `onboarding:view`. Params:
  `{"employeeId", "submissionId"}` (sin nombres: el worker los lee al renderizar).

### 2.6 RPCs solo para `service_role` (sin `p_org`, `revoke ... from public, anon, authenticated`)

| Firma                                                                                                                                                                                  | Uso                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `consume_rate_limit(p_bucket text, p_max integer, p_window_seconds integer) returns boolean`                                                                                           | Envoltorio de `private.rate_limit_hit` (T7). `p_bucket` con prefijo obligatorio `pub:` (check) para no pisar buckets internos.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `submit_public_lead(p_form lead_form, p_fields jsonb, p_extra jsonb, p_ip_hash text, p_notify_to text) returns uuid`                                                                   | Inserta el lead y encola `lead_notification` (`organization_id` null, `recipient_type = 'system'`) a `p_notify_to` (la casilla de `LEADS_NOTIFY_EMAIL`). Sin `p_notify_to` solo guarda.                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `email_claim_batch(p_limit integer default 20, p_lease_seconds integer default 120) returns setof email_outbox`                                                                        | `for update skip locked` sobre `status = 'queued' and next_attempt_at <= now()` o `status = 'sending' and locked_until < now()`; pasa a `sending`, `attempts + 1`, `locked_until = now() + lease`. Re-chequea supresión antes de devolver (si se suprimió en el medio, marca `suppressed` y no la devuelve).                                                                                                                                                                                                                                                                                                           |
| `email_claim(p_id uuid, p_lease_seconds integer default 60) returns setof email_outbox`                                                                                                | Lo mismo para una fila (envío inmediato). Devuelve vacío si ya la tomó otro.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `email_render_context(p_id uuid) returns jsonb`                                                                                                                                        | Todo lo que necesita el render, leído en el servidor: `kind`, `templateKey`, `params`, `org` (`displayName` = `display_name` o `name`, `logoPath`, `replyTo` = `reply_to_email`, `timezone`, `locale`), `recipient` (`firstName`, `locale`), `template` (`subject`, `body` si es `template`/`automation`), `link` (`purpose`, `nonce`, `expiresAt`) solo si el link sigue vigente (no revocado, no vencido, no aceptado/enviado); si no, `link: null` y el worker marca `failed` / `link_invalid`. Variables de plantilla resueltas del empleado/miembro (`nombre`, `apellido`, `puesto`, `area`, `fecha_ingreso`, …). |
| `email_mark_sent(p_id uuid, p_provider_message_id text) returns void`                                                                                                                  | `sent`, `sent_at`, limpia `locked_until`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `email_mark_failed(p_id uuid, p_error_code text, p_permanent boolean) returns void`                                                                                                    | Si `p_permanent` o `attempts >= 5` → `failed`; si no → `queued` con `next_attempt_at = now() + email_backoff(attempts)`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `email_mark_suppressed(p_id uuid, p_status email_status, p_reason text) returns void`                                                                                                  | Solo `suppressed` / `suppressed_env` (allowlist de staging, dominio de demo).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `email_record_event(p_provider_event_id text, p_provider_message_id text, p_type email_event_type, p_payload jsonb, p_occurred_at timestamptz, p_hard_bounce boolean) returns boolean` | Idempotente (`on conflict (provider_event_id) do nothing` → `false`). Busca el outbox por `provider_message_id`. `complained` o `bounced` con `p_hard_bounce` → upsert en `email_suppressions`.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `email_run_automations(p_now timestamptz default now()) returns integer`                                                                                                               | Para cada empresa con automatizaciones activas cuya hora local (`organizations.timezone`) sea `send_hour_local`: cumpleaños (mes/día de `birth_date`; 29/2 → 28/2 en años no bisiestos), aniversarios (`hire_date`, años ≥ 1), primer mes (`hire_date + 1 month`), recordatorio de firma (`document_recipients` `pending` con `sent_on <= hoy - days` y sin recordatorio en esos días; registra `reminded_at`). Empleados no `exited`. Clave `auto:...:<fecha local>`: correrla varias veces en la misma hora no duplica.                                                                                              |
| `email_purge(p_now timestamptz default now()) returns jsonb`                                                                                                                           | `to_address = null, address_purged_at = now()` en filas con más de 90 días; borra `email_events` de más de 180 días y `public_leads` de más de 365. Devuelve los conteos.                                                                                                                                                                                                                                                                                                                                                                                                                                              |

## 3. Links derivados (decisión 3)

`src/server/links/` (T2), sin dependencias nuevas (Web Crypto):

```ts
export type LinkPurpose = "invitation" | "preboarding" | "survey" | "signature";
export function generateLinkNonce(): string; // 16 bytes aleatorios → base64url sin padding (22 chars)
export async function deriveLinkToken(
  secret: string,
  purpose: LinkPurpose,
  nonce: string,
): Promise<string>;
// = base64url(HMAC-SHA256(key = utf8(secret), msg = utf8(`${purpose}:${nonce}`))), sin padding (43 chars)
export async function hashLinkToken(token: string): Promise<string>; // sha256(utf8(token)) en hex minúscula (64)
export async function newDerivedLink(
  purpose: LinkPurpose,
): Promise<{ nonce: string; token: string; tokenHash: string }>;
```

- El secret es `LINK_SIGNING_SECRET` (mínimo 32 caracteres; `serverEnv.linkSigningSecret` tira
  error si falta o es corto). `hashLinkToken` es idéntico al `hashInviteToken` actual, así que
  la búsqueda por `token_hash` no cambia.
- **Vectores fijos** (los tests de T2 los usan tal cual):

  | secret                                     | purpose       | nonce (bytes 00..0f)     | token                                         | token_hash                                                         |
  | ------------------------------------------ | ------------- | ------------------------ | --------------------------------------------- | ------------------------------------------------------------------ |
  | `huma-test-link-signing-secret-0123456789` | `invitation`  | `AAECAwQFBgcICQoLDA0ODw` | `cxwEUNyO7SqfxuEqsSf0PDrsPu4y4tDf1LOK0XV8MV4` | `f6272d9608c4f3399d98e3db2490f1bcbf182914ead58e16020665b58ba947c5` |
  | `huma-test-link-signing-secret-0123456789` | `preboarding` | `AAECAwQFBgcICQoLDA0ODw` | `q2mONSIi7PGucidNKkEVMGlddKUaj6tFVHWWZw-hdk4` | `f129c06cd583b87068cfb9addd916dddf51c2ca2416e9daead60a945ee7fc104` |

- Rotar `LINK_SIGNING_SECRET` invalida los links que solo se pueden **recalcular** (copiar /
  reenviar); los ya enviados siguen funcionando porque la base busca por hash.

## 4. Variables de entorno (nombres exactos; T9 usa esta lista)

| Variable               | Tipo     | Quién la usa | Notas                                                                                                                                                                                       |
| ---------------------- | -------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LINK_SIGNING_SECRET`  | secret   | T2, T3, T4   | Obligatoria donde se emitan links derivados. Generarla con `openssl rand -base64 48`. Distinta por ambiente.                                                                                |
| `EMAIL_API_KEY`        | secret   | T2           | API key de Resend (`re_...`), permiso "Sending access" limitado al dominio. Sin ella → transporte de desarrollo.                                                                            |
| `EMAIL_WEBHOOK_SECRET` | secret   | T2           | Signing secret del webhook de Resend (`whsec_...`). Sin ella, el webhook responde 503 `webhook_disabled`.                                                                                   |
| `EMAIL_FROM_DOMAIN`    | secret\* | T2           | `mail.sekai.com.ar`. Sin ella → transporte de desarrollo.                                                                                                                                   |
| `EMAIL_ALLOWLIST`      | secret\* | T2           | Lista separada por comas: direcciones exactas o `*@dominio`. Ver §5.                                                                                                                        |
| `LEADS_NOTIFY_EMAIL`   | secret\* | T7           | Casilla que recibe los avisos de leads.                                                                                                                                                     |
| `TURNSTILE_SECRET_KEY` | secret   | T7           | Sin ella, en local T7 usa la clave de prueba oficial de Turnstile; en staging/producción el formulario rechaza (`captcha_unavailable`).                                                     |
| `TURNSTILE_SITE_KEY`   | secret\* | T7           | Pública; el servidor la pasa al cliente (no `VITE_`, para no rehacer el build por ambiente).                                                                                                |
| `APP_ENV`              | derivada | T2, T9       | `local` (default) / `staging` / `production`. La pone el deploy según el target, no es un secret de GitHub.                                                                                 |
| `APP_URL`              | derivada | T2, T3, T4   | Base de los links en mails enviados por el cron (no hay request). El deploy la pone: `https://huma-staging.sekai.com.ar` / `https://huma.sekai.com.ar`. Ya la lee `invitations/service.ts`. |
| `MAILPIT_URL`          | local    | T2           | Solo local: `http://127.0.0.1:<prefijo>24`. Sin ella el transporte de desarrollo solo loguea (sin PII: id de outbox, kind, dominio del destinatario).                                       |

\* No son secretas, pero se cargan igual como secrets del environment para tener una sola
lista y no depender de `vars`. El deploy omite las que falten con un `::warning::` que nombra
cuáles faltan (nunca imprime valores).

## 5. Protecciones de envío (orden en el worker, T2)

1. `email_claim*` (lease) → `email_render_context`.
2. Dirección null (purgada) → `failed` / `no_address`.
3. Dominio reservado o dirección/dominio de demo → `suppressed_env` / `reserved_domain` o
   `demo_address`. Lista de demo en `src/server/email/demo-addresses.ts` (T2), generada a partir
   de `src/lib/demo-people.ts` y `src/lib/demo-roster.ts` (hoy usan `huma.com`, `huma.app`,
   `gmail.com`, `outlook.com`, `icloud.com`): se bloquean los dominios `huma.com` y `huma.app` y
   las **direcciones exactas** de los otros dominios. Un test compara la lista con los demos.
4. `APP_ENV !== "production"` y la dirección no matchea `EMAIL_ALLOWLIST` → `suppressed_env` /
   `not_allowlisted`. Allowlist vacía fuera de producción = **no se manda nada** (falla cerrada).
5. Transporte. Errores: 4xx de validación de Resend (422, 403 dominio no verificado) →
   `p_permanent = true`; 429, 5xx, timeout (10 s), error de red → reintento con backoff.
6. `email_mark_sent` con el `id` de Resend.

La supresión (bounces/quejas) y los topes viven en la base (§2.3).

## 6. Webhook `/api/webhooks/email` (T2)

- Archivo: `src/routes/api.webhooks.email.ts`, `createFileRoute("/api/webhooks/email")` con
  `server: { handlers: { POST } }` (patrón del Apéndice A). Cualquier otro método → 405.
- Orden: (1) sin `EMAIL_WEBHOOK_SECRET` → 503; (2) `content-length` > 64 KiB → 413, y leer el
  stream cortando a 64 KiB aunque el header mienta; (3) headers `svix-id`, `svix-timestamp`,
  `svix-signature` obligatorios → si no, 401; (4) `|now - svix-timestamp| > 300 s` → 401;
  (5) firma: `base64(HMAC-SHA256(base64decode(secret sin "whsec_"), "${id}.${timestamp}.${rawBody}"))`
  contra cada `v1,<firma>` del header, comparación en tiempo constante → si ninguna, 401;
  (6) recién ahí `JSON.parse`; tipos `email.sent|delivered|delivery_delayed|bounced|complained|failed`
  → `email_record_event` con `provider_event_id = svix-id`; otros → 204 sin guardar.
  (7) 204 siempre que se guardó o era duplicado.
- Sin dependencia nueva (no se agrega el paquete `svix`): la verificación es ~30 líneas de Web
  Crypto con tests de vector fijo (generado en el test con el mismo algoritmo y un vector de la
  documentación de Svix si T2 lo consigue).
- Logs: solo `email.webhook.<código>` y el `svix-id`.

## 7. Envío inmediato y cron (T2)

### 7.1 Envío inmediato

`src/server/email/send-now.ts`: `sendSoon(outboxId: string): Promise<void>`. Llama a
`email_claim(id)` y procesa. Si `getRequest().waitUntil` es función (workerd), registra la
promesa y vuelve enseguida; si no (vite dev, tests), `await` con timeout de 3 s y captura todo
error (el cron reintenta). Las server functions que encolan (T3, T4, T5) llaman `sendSoon` con
el `outboxId` que devuelve su RPC.

### 7.2 Cron

- `vite.config.ts` (T2, solo el bloque de Nitro):

  ```ts
  experimental: { tasks: true },
  tasks: { "cron:tick": { handler: fileURLToPath(new URL("./src/server/cron/nitro-task.ts", import.meta.url)) } },
  scheduledTasks: { "* * * * *": ["cron:tick"] },
  ```

  **El `handler` tiene que ser una ruta absoluta**: con `./src/...` Rollup falla con
  `failed to resolve import "src/server/..." from "#nitro/virtual/tasks"` (visto en la prueba).

- `wrangler.jsonc`: **no se toca** (Nitro agrega `triggers` en el nivel superior y `env.staging`
  lo hereda). **[desvío]** sale de los archivos de T2.
- `src/server/cron/dispatcher.ts`: `runCronTick(now: Date): Promise<CronReport>` — función pura
  respecto del runtime (sin Nitro), que corre los jobs de `src/server/cron/jobs.ts` cuyo
  `shouldRun(now)` dé true, cada uno con su try/catch y un presupuesto de tiempo, y loguea una
  sola línea `cron.tick` con `{job: ok|error|skipped}` (sin PII).
- `src/server/cron/nitro-task.ts`: adaptador fino `defineTask({ run: () => runCronTick(new Date()) })`.
  Si hiciera falta el plan B (§7.5), es otro adaptador sobre el mismo `runCronTick`.
- Jobs de T2: `email.drain` (cada minuto, hasta 50 mails o 20 s), `email.purge` (03:00 UTC).
  T6 agrega `email.automations` (cada 15 min: `minute % 15 === 0`, llama a
  `email_run_automations`). B3 (archivos huérfanos) y B5 suman los suyos en `jobs.ts`.
- Límite de CPU: 10 ms por invocación en Workers Free (el tiempo esperando a la red no cuenta,
  pero el render y el HMAC sí). Con lotes chicos alcanza para el piloto; si los logs muestran
  `exceededCpu`, hace falta Workers Paid (decisión del usuario, en PENDIENTES).

### 7.3 Local

En `vite dev` no hay Nitro: el cron no corre. Para vaciar la cola a mano:
`bun run cron:tick` (T2 agrega el script en `package.json` → `bun scripts/cron-tick.ts`), que
llama a `runCronTick` con la misma guarda de `scripts/seed-guard.ts` (rechaza una
`SUPABASE_URL` no local sin `--remote`).

### 7.4 Probar el cron real en local

`bun run build`, copiar `.output/server/wrangler.json` sin la clave `assets`, y
`bunx wrangler dev --config <copia> --env staging --test-scheduled --local --var SUPABASE_URL:... ...`

- `curl "http://127.0.0.1:<puerto>/cdn-cgi/handler/scheduled?cron=*+*+*+*+*"` (§1, prueba 1b).

### 7.5 Plan B (solo si el cron no corre en staging)

Worker aparte `huma-cron` (directorio `workers/huma-cron/`, `wrangler.jsonc` propio con
`triggers.crons = ["* * * * *"]`) que hace `POST https://<app>/api/internal/cron` con
`Authorization: Bearer ${CRON_SECRET}`; la ruta compara en tiempo constante y llama a
`runCronTick`. Necesita una segunda aplicación bypass de Access para ese path y el secret
`CRON_SECRET` en los dos Workers. No se implementa salvo que falle la verificación de §1.

## 8. Render (T2) y plantillas

- `src/server/email/render.ts`: `renderEmail(ctx) → { subject, html, text }`. Variables
  `{{nombre}}` y demás (las 13 actuales + `{{empresa}}` de la organización, no de
  `localStorage`) con escape HTML en el cuerpo; el asunto se arma como texto plano y se rechaza
  `\r`/`\n`. Variable desconocida → queda vacía. Nunca HTML del usuario: el cuerpo es texto con
  saltos de línea → `<p>`/`<br>`. Links solo los que arma el servidor (link derivado, `APP_URL`).
- Layout: tabla simple, logo de la empresa desde la URL pública del bucket de branding de B9
  (`logo_path`) si hay, nombre visible, pie con "Enviado por HUMA en nombre de <empresa>".
- Mails de sistema (`invitation`, `preboarding_link`, `document_reminder`,
  `preboarding_submitted`, `lead_notification`): textos en el namespace nuevo **`email`**
  (`src/locales/{es,en}/email.ts`, de T2), en el idioma `default_locale` de la empresa.
- Catálogo de plantillas (14 + 3 HUMA): `src/server/email/templates/catalog.ts` (T5).

## 9. Archivos exclusivos por tarea (confirmados contra el código de `1f9aa0d`)

| Tarea | Archivos                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| T0    | `docs/B4-DESIGN.md`, sección B4 de `docs/plan/PENDIENTES-USUARIO.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| T9    | `.github/workflows/deploy.yml`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| T1    | `supabase/migrations/20261211000000_email.sql`, `supabase/tests/database/21_email_rls.test.sql`, `22_email_rpcs.test.sql`, `23_email_worker.test.sql`.                                                                                                                                                                                                                                                                                                                                                       |
| T2    | `src/server/email/**` (salvo `templates/**` y `automations/**`), `src/server/links/**`, `src/server/cron/**` (T6 solo agrega una entrada en `jobs.ts`), `src/routes/api.webhooks.email.ts` + `src/routeTree.gen.ts`, `vite.config.ts` (solo el bloque de Nitro), `src/server/env.ts` y `src/server/env.test.ts` (variables de mail, links, `APP_ENV`, `APP_URL`), `.dev.vars.example` (mismas), `scripts/cron-tick.ts`, `package.json` (solo el script `cron:tick`), `src/locales/{es,en}/email.ts` (nuevo). |
| T3    | `src/server/invitations/**` (incluido `tokens.ts` → links derivados), `src/lib/invitations.functions.ts`, `src/server/auth/actions.ts` (solo el reset), `src/routes/dashboard.admin.tsx` (solo el diálogo de invitar, "reenviar" y "copiar link"), `src/routes/auth.accept-invite.tsx`, `supabase/config.jsonc` (solo `auth` y `local_smtp`), `src/locales/{es,en}/{admin,auth}.ts`.                                                                                                                         |
| T4    | `src/server/people/service.ts` (solo la emisión del link), `src/server/preboarding/**`, `issuePreboardingLinkFn` en `src/lib/people.functions.ts`, `preboardingLink` en `src/lib/people/actions.ts`, `src/components/new-hire-wizard.tsx` (solo ese paso), `src/routes/dashboard.onboarding.tsx` (solo esa acción), `src/locales/{es,en}/{onboarding,preboarding,newHire}.ts`.                                                                                                                               |
| T5    | `src/routes/dashboard.templates.tsx`, `src/components/use-template-dialog.tsx`, `src/lib/email-templates.functions.ts` (nuevo), `src/server/email/templates/**` (nuevo), `src/lib/email-templates/**` (nuevo), `src/lib/legacy-storage.ts`, `src/routes/dashboard.calendar.tsx` (solo acciones de mail), `src/routes/dashboard.documents.tsx` (solo el recordatorio), `src/locales/{es,en}/{templates,calendar,documents}.ts`.                                                                               |
| T6    | `src/server/email/automations/**` (nuevo), una línea en `src/server/cron/jobs.ts`, `src/lib/email-automations.functions.ts` (nuevo), `src/components/settings/email-automations.tsx` (nuevo), `src/routes/dashboard.settings.tsx` (solo sumar la sección), `src/locales/{es,en}/settings.ts`. La suscripción "avisarme cuando llega un preboarding" va en esa misma sección.                                                                                                                                 |
| T7    | `src/lib/contact.functions.ts`, `src/components/landing/contact-section.tsx`, `src/server/security/turnstile.ts` y `rate-limit.ts` (nuevos), `src/server/env.ts` + `src/server/env.test.ts` + `.dev.vars.example` (solo Turnstile y `LEADS_NOTIFY_EMAIL`; T7 arranca cuando T2 terminó, así que no se pisan), `src/locales/{es,en}/landing.ts`. Si el CSP de B10 bloquea el script de Turnstile, el cambio en `src/security-headers.ts` se describe en el reporte (no es de T7).                             |
| T8    | `src/routes/dashboard.admin.tsx` (solo links de ventas/ayuda; T8 va después de T3), `src/components/humi-chat.tsx` y `src/lib/humi.ts` (solo el mail de soporte), `src/locales/{es,en}/{admin,humi}.ts`.                                                                                                                                                                                                                                                                                                     |

Comparten archivo y por eso no corren a la vez: T2→T7 (`env.ts`, `.dev.vars.example`), T3→T8
(`dashboard.admin.tsx`), T2→T6 (`jobs.ts`), T2→T5 (`src/server/email/` raíz: T5 solo crea
`templates/`).

## 10. Qué queda fuera de B4

- Antivirus, B5 (encuestas) y B6 (firma) usan este contrato pero no se implementan acá.
- Sacar el `issue_preboarding_link` de 6 argumentos (requiere tocar los tests 07 y 12).
- Planes y topes por plan (B7): hoy constantes 500/día por empresa y 20/día por destinatario.

## Apéndice A — Código de las pruebas (no está en la rama)

```ts
// vite.config.ts, dentro de nitro({...})
experimental: { tasks: true },
tasks: { "poc:tick": { handler: fileURLToPath(new URL("./src/server/poc-tick.ts", import.meta.url)) } },
scheduledTasks: { "* * * * *": ["poc:tick"] },

// src/server/poc-tick.ts
import { defineTask } from "nitro/task";
export default defineTask({
  meta: { name: "poc:tick" },
  run({ context }) {
    const hasWait = typeof (context as { cloudflare?: { context?: { waitUntil?: unknown } } })
      ?.cloudflare?.context?.waitUntil === "function";
    console.log(`POC_CRON_TICK ${new Date().toISOString()} waitUntil=${hasWait} env=${Boolean(process.env.SUPABASE_URL)}`);
    return { result: "ok" };
  },
});

// src/routes/api.webhooks.email.ts
import { createFileRoute } from "@tanstack/react-router";
import { getRequest } from "@tanstack/react-start/server";
export const Route = createFileRoute("/api/webhooks/email")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const raw = await request.text();
        const r = getRequest() as Request & { waitUntil?: (p: Promise<unknown>) => void };
        r.waitUntil?.(new Promise((res) => setTimeout(() => { console.log("POC_WAITUNTIL_DONE"); res(null); }, 1500)));
        console.log("POC_RESPONSE_RETURNED");
        return Response.json({ len: raw.length, raw, waitUntil: typeof r.waitUntil === "function", sameReq: r === request });
      },
    },
  },
});
```

Comandos: `bun run build`; copia de `.output/server/wrangler.json` sin `assets`;
`bunx wrangler dev --config <copia> --env staging --test-scheduled --port 8803 --local --var SUPABASE_URL:http://127.0.0.1:1`;
`curl "http://127.0.0.1:8803/cdn-cgi/handler/scheduled?cron=*+*+*+*+*"`;
`curl -X POST http://127.0.0.1:8803/api/webhooks/email -d '{"x":1}'`.
