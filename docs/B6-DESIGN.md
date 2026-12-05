# B6 — Diseño congelado: conformidad con firma electrónica propia de HUMA

Contrato de la T0 de B6, escrito contra el código de `81480a6` (develop). Las tareas T1 a T4
lo siguen al pie de la letra; los desvíos se marcan **[desvío]** en el reporte de cada tarea.
Identificadores en inglés; textos de pantalla solo por i18n (es/en).

## 0. Decisión del usuario (vinculante)

- B6 **no** integra un proveedor de firma ni ofrece **firma digital**. Es una **firma
  electrónica propia de HUMA** (Ley 25.506, art. 5) que sirve **solo** para que el empleado
  deje constancia de **recepción y conformidad** de un documento que le manda la empresa:
  recibos ya firmados digitalmente por el sistema de liquidación del cliente, políticas,
  contratos, anexos.
- Costo externo cero: sin certificador licenciado, sin proveedor pago. Lo único nuevo es la
  dependencia `pdf-lib` (MIT, corre en el Worker) para la constancia.
- El empleado **no** es usuario de la plataforma: actúa con un **link personal de un solo
  destinatario** (mismo patrón que preboarding B3 y encuestas B5) más un **código de 6 dígitos**
  que recibe por mail al momento de firmar.
- Puede **firmar** (dar conformidad) o **rechazar con motivo**.
- La marca manual queda solo como `signed_offline` (firmado en papel) con escaneo obligatorio.
- Conservación: los firmados y sus constancias no se borran con la baja del empleado; el
  borrado de empresa (B10) los exporta.
- No se construye ningún adaptador de proveedor. Queda una costura barata (§10) por si algún
  día se suma firma digital.

## 1. Valor probatorio (qué junta HUMA y por qué)

Firma electrónica: si el empleado la desconoce, la empresa tiene que probarla. Por eso cada
conformidad junta, en el momento, y guarda de forma inmutable:

| Evidencia                                   | Dónde queda                                                                                        |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Posesión del mail del destinatario (link)   | `signature_links.signer_email` (copia al enviar) + hash del token                                  |
| Posesión actual del mail (código de 6 díg.) | evento `otp_verified` con hora, IP y user agent                                                    |
| Documento exacto                            | SHA-256 de los bytes del PDF (`stored_files.sha256`, copiado en `signature_links.document_sha256`) |
| Que lo abrió                                | evento `document_viewed` (obligatorio antes de firmar)                                             |
| Consentimiento explícito                    | casilla + texto exacto mostrado (`consent_text`, `consent_locale`, `consent_version`, su SHA-256)  |
| Nombre escrito por el firmante              | `signed_name` (y el nombre del legajo al lado, para comparar)                                      |
| Hora                                        | `now()` del servidor de base (no del navegador)                                                    |
| IP y user agent                             | en cada evento                                                                                     |
| Secuencia completa                          | `signature_events` (append-only, trigger que impide update/delete)                                 |
| Constancia                                  | PDF generado en el Worker, archivo inmutable en el legajo, con su propio SHA-256 en `audit_log`    |

**Honestidad del modelo:** el link y el código llegan a la **misma casilla**. El código no es
un segundo factor independiente: prueba que quien firma controla esa casilla **en el momento
de firmar** (un link filtrado por logs, un reenvío o un escáner de mails no alcanza para
firmar). El valor probatorio descansa en el control del mail + la secuencia de eventos + la
integridad del documento. Así se explica en la constancia y en la pantalla (texto legal en
borrador, §12).

## 2. Migraciones y tests (T1)

Dos archivos (los valores de enum nuevos no se pueden usar en la misma transacción en que se
agregan, igual que B5):

- **`supabase/migrations/20261219000000_signatures_enums.sql`**
- **`supabase/migrations/20261219000100_signatures.sql`**

Tests pgTAP nuevos: **`34_signatures_rls.test.sql`**, **`35_signatures_rpcs.test.sql`**,
**`36_signatures_public.test.sql`**. Tests que T1 **edita** **[desvío respecto de "no se tocan"]**:
`12_files_rls.test.sql` (lista de RPCs y el `update` directo de `signed_on`) y
`15_documents.test.sql` (usa `mark_document_signed`), porque esa función se **elimina** (§2.4):
dejarla sería dejar un "firmado" sin prueba. Los demás tests (00 a 33) pasan sin cambios.

### 2.1 Tipos (`..._signatures_enums.sql`)

```sql
alter type public.document_recipient_status add value if not exists 'declined';
alter type public.document_recipient_status add value if not exists 'signed_offline';
alter type public.employee_file_source add value if not exists 'signature_evidence';
alter type public.employee_file_source add value if not exists 'signature_offline';
alter type public.email_kind add value if not exists 'signature_request';
alter type public.email_kind add value if not exists 'signature_reminder';
alter type public.email_kind add value if not exists 'signature_otp';
alter type public.email_kind add value if not exists 'signature_receipt';
alter type public.org_notification_kind add value if not exists 'document_signed';
alter type public.org_notification_kind add value if not exists 'document_declined';

create type public.signature_event_type as enum (
  'link_issued', 'request_sent', 'reminded', 'document_viewed', 'otp_sent', 'otp_failed',
  'otp_locked', 'otp_verified', 'signed', 'declined', 'cancelled', 'evidence_stored',
  'signed_offline', 'link_revoked');
```

`document_recipients.status` sigue siendo la **única** fuente de verdad del estado
(`pending | signed | declined | cancelled | signed_offline`); `expired` sigue siendo derivado
(`pending` con link vencido o `due_date` pasada). No hay un estado paralelo de "pedido".

### 2.2 Cambios a tablas existentes

**`stored_files`**: el check de `uploaded_via` pasa a `('app', 'preboarding', 'signature')`
(drop + add con el mismo nombre). `signature` = constancia generada por el servidor.

**`documents`**:

- `+ signature_required boolean not null default false`.
- `check (not signature_required or file_id is not null)`: sin PDF no hay conformidad.
- Trigger `documents_file_immutable` (`before update`): si cambia `file_id`, `name` o
  `signature_required` → `42501`. **Documento enviado = inmutable; nueva versión = nuevo
  envío.** (`stored_files` ya es inmutable salvo columnas de escaneo.)

**`document_recipients`**:

- `+ signed_at timestamptz` (hora exacta; `signed_on` queda como fecha local para la UI).
- `+ declined_at timestamptz`, `+ decline_reason text check (length(trim(decline_reason)) between 3 and 1000)`.
- `+ evidence_file_id uuid` → FK compuesta `(organization_id, evidence_file_id)` a `stored_files`.
- `+ offline_file_id uuid` → FK compuesta a `stored_files`.
- Checks reemplazados (drop + add):
  - `(status in ('signed','signed_offline')) = (signed_on is not null)`
  - `(status = 'signed') = (signed_at is not null)`
  - `(status = 'declined') = (declined_at is not null and decline_reason is not null)`
  - `(status = 'signed_offline') = (offline_file_id is not null)`
  - `evidence_file_id is null or status = 'signed'`
  - el de `cancelled` queda igual.
- Trigger `document_recipients_terminal` (`before update`): desde `signed`, `declined`,
  `signed_offline` y `cancelled` no hay transición, salvo `evidence_file_id` null → valor en
  `signed`. No se agrega guard de `delete`: no existe ningún camino que borre destinatarios
  salvo el `on delete cascade` del borrado de empresa (B10), que tiene que seguir funcionando
  (test 28 sin cambios).

**`employee_files`**: hoy `document_recipient_id` es `unique` y
`check ((source = 'signature') = (document_recipient_id is not null))`. Un destinatario puede
tener hasta dos filas (el documento y la constancia, o el documento y el escaneo):

- drop `unique (document_recipient_id)` → `unique (document_recipient_id, source)`.
- check nuevo: `(source in ('signature','signature_evidence','signature_offline')) = (document_recipient_id is not null)`.

**`email_outbox`**: checks `link_table in ('invitations','preboarding_links','survey_invitations','signature_links')`
y `link_purpose in ('invitation','preboarding','survey','signature')` (drop + add, mismo nombre).

**Vista `document_rows`** (`create or replace`, mismas columnas al principio, nuevas al final):
`signature_required`, `signed_at`, `declined_at`, `decline_reason`, `evidence_file_id`,
`offline_file_id`, `link_expires_at` (del link vigente), `signer_email` (del link vigente) y
`display_status` = `expired` si `pending` y (`due_date` pasada **o** link vigente vencido),
`evidence_pending` si `signed` y `evidence_file_id is null`, si no `status`.
`recipient_email` sigue saliendo del empleado.

### 2.3 Tablas nuevas

Todas: `organization_id` FK `on delete cascade`, FKs compuestas, `enable` + `force row level security`.

**`signature_links`** — **sin política**, `revoke all ... from anon, authenticated` (como
`survey_invitations`). Un link por envío al destinatario; un recordatorio no crea link nuevo.

| Columna           | Tipo / constraint                                                                              |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| `id`              | `uuid pk default gen_random_uuid()`                                                            |
| `organization_id` | `uuid not null`                                                                                |
| `recipient_id`    | `uuid not null` → FK compuesta a `document_recipients (organization_id, id) on delete cascade` |
| `token_nonce`     | `text not null check (token_nonce ~ '^[A-Za-z0-9_-]{22}$')`                                    |
| `token_hash`      | `text not null unique check (token_hash ~ '^[0-9a-f]{64}$')`                                   |
| `signer_email`    | `extensions.citext not null` (mismo check que `email_outbox.to_address`), copia al emitir      |
| `document_sha256` | `text not null check (~ '^[0-9a-f]{64}$')`, copia de `stored_files.sha256` al emitir           |
| `expires_at`      | `timestamptz not null` (entre `now() + 1 day` y `now() + 90 days`)                             |
| `revoked_at`      | `timestamptz null`                                                                             |
| `viewed_at`       | `timestamptz null` (primer `document_viewed`)                                                  |
| `otp_nonce`       | `text null check (~ '^[A-Za-z0-9_-]{22}$')`                                                    |
| `otp_hash`        | `text null check (~ '^[0-9a-f]{64}$')`                                                         |
| `otp_expires_at`  | `timestamptz null`                                                                             |
| `otp_attempts`    | `smallint not null default 0 check (between 0 and 5)` (del código vigente)                     |
| `otp_sent_count`  | `smallint not null default 0 check (between 0 and 20)` (vida del link)                         |
| `otp_verified_at` | `timestamptz null` (vale 15 min para firmar o rechazar)                                        |
| `created_by`      | `uuid null references auth.users on delete set null`                                           |
| `created_at`      | `timestamptz not null default now()`                                                           |

Checks: `(otp_nonce is null) = (otp_hash is null) and (otp_hash is null) = (otp_expires_at is null)`.
Índice parcial único `(recipient_id) where revoked_at is null` (un solo link vigente por
destinatario). Índice `(organization_id, recipient_id)`.

**`signature_events`** — `select` para `private.can_access(organization_id, 'documents', 'edit')`.
Append-only: trigger `signature_events_immutable` (`before update or delete` → `42501`; el
borrado de empresa usa el mismo mecanismo que `audit_log`, ver `20261216000000_org_deletion.sql`
y replicarlo).

| Columna           | Tipo                                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------------------- |
| `id`              | `bigint generated always as identity pk`                                                             |
| `organization_id` | `uuid not null`                                                                                      |
| `recipient_id`    | `uuid not null` → FK compuesta a `document_recipients` (`on delete cascade`)                         |
| `link_id`         | `uuid null` → FK a `signature_links (id) on delete set null`                                         |
| `type`            | `signature_event_type not null`                                                                      |
| `occurred_at`     | `timestamptz not null default clock_timestamp()`                                                     |
| `ip`              | `inet null`                                                                                          |
| `user_agent`      | `text null check (length(user_agent) <= 300)`                                                        |
| `actor`           | `uuid null references auth.users on delete set null` (acciones de la empresa)                        |
| `data`            | `jsonb not null default '{}' check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 2048)` |

`data` por tipo (solo esto, nunca tokens ni códigos): `request_sent`/`reminded` → `{outboxId}`;
`otp_sent` → `{outboxId, n}`; `otp_failed` → `{attempt}`; `signed` → `{documentSha256,
consentVersion, consentLocale, consentTextSha256}`; `declined` → `{}` (el motivo vive en
`document_recipients`); `evidence_stored` → `{fileId, sha256}`; `signed_offline` → `{fileId}`.
Índice `(organization_id, recipient_id, occurred_at)`.

**`signature_consents`** — sin política (el texto lo leen las RPCs y la constancia). Una fila
por firma: guarda el **texto exacto** que vio el firmante.
`recipient_id uuid pk` (FK compuesta, `on delete cascade`), `organization_id`,
`consent_version text check (~ '^[0-9]{4}-[0-9]{2}-v[0-9]+$')`, `consent_locale text check (in ('es','en'))`,
`consent_text text check (length between 20 and 4000)`, `consent_text_sha256 text check (hex 64)`,
`signed_name text check (length(trim(signed_name)) between 3 and 150 and signed_name !~ '[\r\n]')`,
`registered_name text` (nombre del legajo al firmar), `created_at`. Inmutable (mismo trigger).
La RPC verifica que `sha256(consent_text) = consent_text_sha256`.

### 2.4 RPCs para `authenticated` (`security definer`, `set search_path = ''`, permiso primero, `revoke ... from public, anon`)

Todas tienen `p_org` y pasan el probe del check 7 del lint (permiso antes de validar).

| Firma                                                                                                                                                               | Permiso                               | Qué hace                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `send_document_for_signature(p_org uuid, p_document jsonb, p_file jsonb, p_links jsonb, p_expires_at timestamptz, p_ip inet default null) returns jsonb`            | `documents:edit`                      | `p_document` = `{name, category, message?, dueDate?}` (mismas reglas que `create_document`). `p_file` obligatorio (PDF, `register_stored_file`, área `documents`). `p_links` = array de 1 a 200 `{employeeId, tokenNonce, tokenHash}` (sin repetidos; cada empleado de `p_org`, no `exited`). Dirección: `work_email`, si no `personal_email`; si alguno no tiene → `P0001 recipient_without_email` con `detail` = lista de ids (la pantalla ya lo filtró con el preview). `p_expires_at` entre mañana y 90 días; si hay `dueDate`, `p_expires_at` = fin de ese día en la zona de la empresa como máximo. Inserta `documents` (`signature_required = true`), un `document_recipients` y un `signature_links` por empleado (con `signer_email` y `document_sha256`), evento `link_issued` + `request_sent`, y encola `signature_request` por cada uno (`p_enforce_quota = false`, como B5: el tamaño ya está acotado a 200). Auditoría `document.signature_requested` `{recipients, fileId, sha256}`. Devuelve `{"documentId", "outboxIds": [...]}`. |
| `signature_send_preview(p_org uuid, p_employees uuid[]) returns table (employee_id uuid, has_email boolean, uses_personal boolean)`                                 | `documents:edit`                      | Para que la pantalla avise antes de enviar. No devuelve direcciones.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `issue_signature_link(p_org uuid, p_recipient uuid, p_token_nonce text, p_token_hash text, p_expires_at timestamptz, p_ip inet default null) returns uuid`          | `documents:edit`                      | Para destinatarios `pending` de documentos **legados** (con PDF, sin link) o para reemplazar un link vencido o enviado a un mail viejo. Pone `signature_required = true` si el documento tiene PDF (si no, `P0001 document_without_file`), revoca el link vigente (evento `link_revoked`), crea el nuevo con el mail y SHA-256 del momento, encola `signature_request`. Rate limit `sig:issue:<recipient>` 5/día. Auditoría `document.signature_link_issued`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `remind_document(p_org uuid, p_recipient uuid, p_ip inet default null) returns timestamptz` (misma firma, `create or replace`)                                      | `documents:edit`                      | Igual que hoy, más rate limit `sig:remind:<recipient>` **1 por hora y 3 por día** → `P0001 rate_limited`. Si el destinatario tiene link vigente no vencido, encola `signature_reminder` (link recalculado del nonce, clave `sig_remind:<recipient>:<epoch>`) y evento `reminded`; si no, el `document_reminder` de B4 como hoy.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `cancel_document(p_org uuid, p_recipient uuid, p_ip inet default null) returns void` (misma firma)                                                                  | `documents:edit`                      | Igual que hoy + revoca el link vigente y evento `cancelled`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `mark_document_signed_offline(p_org uuid, p_recipient uuid, p_file jsonb, p_ip inet default null) returns date`                                                     | `documents:edit` **y** `records:edit` | Reemplaza a `mark_document_signed` (**se borra** con `drop function`). Solo desde `pending`. `p_file` obligatorio (PDF o imagen, área `employees`, legajo del destinatario). Revoca el link, `status = 'signed_offline'`, `signed_on`, `offline_file_id`, dos filas en `employee_files` (`signature` → documento original si hay, `signature_offline` → escaneo), evento `signed_offline`, auditoría `document.signed_offline`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `list_signature_events(p_org uuid, p_recipient uuid) returns table (type signature_event_type, occurred_at timestamptz, ip inet, user_agent text, actor_name text)` | `documents:view`                      | Para el panel de detalle. **[nota]** IP y user agent son datos personales: se muestran solo con `documents:edit`; con `view` salen `null`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

`authorize_file_download(p_org, p_kind, p_id, p_ip)` (`create or replace`, misma firma) suma
dos `p_kind`: `signature_evidence` y `signature_offline` (`documents:edit`, ver `20261219000200_signatures_hardening.sql`; el `p_id` es el
`document_recipient`). Los archivos del legajo siguen saliendo por `employee_file`
(`records:view`).

`create_document` queda para documentos **informativos** sin conformidad (`signature_required
= false`); la pantalla deja de ofrecerla para "pedir firma" (§7).

### 2.5 RPCs solo para `service_role` (sin `p_org`, `revoke ... from public, anon, authenticated`)

Todas reciben `p_token_hash`, `p_ip inet`, `p_user_agent text` (cortado a 300). El "invalid"
compartido por IP usa un bucket propio con el mismo helper de B3:
`private.pb_ip_bucket('sig_invalid', ip)` (IPv6 por /64), **20 por 10 min**; una vez pasado, la
IP queda bloqueada para todo el flujo de firma durante la ventana aunque el token sea válido.
Inválido, vencido, revocado y cancelado → `invalid` (mismo mensaje; sin enumeración).

| Firma                                                                                                                                        | Límites                                                                                             | Qué hace                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signature_resolve(p_token_hash text, p_ip inet) returns jsonb`                                                                              | `sig:resolve:ip` 60/10 min; `sig:resolve:tok` 60/h solo si el hash existe                           | **Solo lectura del estado** (lo usa el GET). Devuelve `{"status": "pending"\|"signed"\|"declined"\|"signed_offline"\|"invalid"\|"rate_limited", "org": {displayName, logoPath}, "document": {name, message, sha256, sizeBytes, dueDate}, "signer": {firstName, emailMasked}, "otp": {verified: bool, expiresAt}, "viewed": bool, "signedAt", "declinedAt"}`. `emailMasked` = `j***@d***.com`. No escribe nada salvo el contador de rate limit. Para `signed`/`declined` el link sigue sirviendo **30 días después** del evento (para bajar la copia), aunque `expires_at` haya pasado.                                                                                                                                                                                                                                                                  |
| `signature_view_document(p_token_hash text, p_ip inet, p_user_agent text) returns jsonb`                                                     | `sig:view:tok` 30/h                                                                                 | Solo `pending` (o `signed`, para descargar la copia). Devuelve `{object_path, download_name}` del PDF; registra `document_viewed` (y `viewed_at` la primera vez). El servidor firma la URL de 60 s (adjunto, dominio de Supabase, como B3).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `signature_request_otp(p_token_hash text, p_otp_nonce text, p_otp_hash text, p_ip inet, p_user_agent text) returns jsonb`                    | `sig:otp:tok` **3 por 10 min y 10 por día**, `sig:otp:ip` 20/h; tope de vida `otp_sent_count <= 20` | Solo `pending` con `viewed_at` no null (si no, `{"status": "view_first"}`). Reemplaza el código vigente (nonce, hash, `otp_expires_at = now() + 10 min`, `otp_attempts = 0`, `otp_verified_at = null`), `otp_sent_count + 1`, encola `signature_otp` a `signer_email` (`p_enforce_quota = false`; clave `sig_otp:<link>:<n>`), evento `otp_sent`. Devuelve `{"status": "sent", "outboxId", "expiresAt"}` o `rate_limited`.                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `signature_verify_otp(p_token_hash text, p_otp_hash text, p_ip inet, p_user_agent text) returns jsonb`                                       | `sig:verify:ip` 30/10 min                                                                           | `for update` del link. Sin código vigente o vencido → `{"status": "otp_expired"}`. Hash distinto → `otp_attempts + 1`, evento `otp_failed`; al llegar a 5 borra el código (`otp_locked`, hay que pedir otro) → `{"status": "otp_invalid", "remaining": n}` / `{"status": "otp_locked"}`. Igual → `otp_verified_at = now()`, borra nonce/hash (un solo uso), evento `otp_verified` → `{"status": "verified"}`. Comparación por igualdad de hash hex en SQL (sin canal de tiempo útil: el valor comparado es un hash).                                                                                                                                                                                                                                                                                                                                    |
| `signature_sign(p_token_hash text, p_document_sha256 text, p_signed_name text, p_consent jsonb, p_ip inet, p_user_agent text) returns jsonb` | `sig:sign:tok` 10/h                                                                                 | `for update` del link y del destinatario. Exige: link vigente, destinatario `pending`, `viewed_at` no null, `otp_verified_at` dentro de 15 min, `p_document_sha256` = `signature_links.document_sha256` = `stored_files.sha256` del documento (si no → `{"status": "document_changed"}`), `p_consent` = `{version, locale, text, textSha256}` válido. En una transacción: `signature_consents`, `status = 'signed'`, `signed_at = now()`, `signed_on = org_today`, `employee_files` `signature` (documento original, como hoy), evento `signed`, `org_notifications` `document_signed` (módulo `documents`), encola `signature_receipt` al firmante, auditoría `document.signed_electronic` con `actor` null y `{recipientId, documentSha256}`. Invalida el OTP (`otp_verified_at = null`). Devuelve `{"status": "signed", "recipientId", "signedAt"}`. |
| `signature_decline(p_token_hash text, p_reason text, p_ip inet, p_user_agent text) returns jsonb`                                            | `sig:sign:tok` (compartido)                                                                         | Mismas exigencias de link y **OTP verificado** (rechazar también es una manifestación). `status = 'declined'`, motivo, evento `declined`, notificación `document_declined`, auditoría `document.declined`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `signature_evidence_context(p_recipient uuid) returns jsonb`                                                                                 | —                                                                                                   | Todo lo de la constancia (§5) leído de la base. Solo para `signed`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `signature_attach_evidence(p_recipient uuid, p_file jsonb) returns uuid`                                                                     | —                                                                                                   | Idempotente: si `evidence_file_id` ya existe, lo devuelve sin tocar nada (el objeto subido de más queda para el job de huérfanos de B3). Si no, `register_stored_file(org, 'employees', employee_id, p_file, 'signature', array['application/pdf'])`, `evidence_file_id`, `employee_files` (`signature_evidence`, categoría del documento, nombre "Constancia de conformidad – <documento>"), evento `evidence_stored`, auditoría `document.evidence_stored` `{fileId, sha256}`.                                                                                                                                                                                                                                                                                                                                                                        |
| `signature_pending_evidence(p_limit integer default 20) returns table (recipient_id uuid)`                                                   | —                                                                                                   | Firmados sin constancia con `signed_at < now() - interval '2 minutes'`, para el cron.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

Ninguna RPC pública devuelve el nombre completo, el mail completo ni el legajo del empleado
antes de verificar el código: solo el primer nombre y el mail enmascarado (para que la persona
sepa que el link es suyo).

### 2.6 B4: render y automatizaciones

- `email_render_context(uuid)`: misma firma; copiar el cuerpo vigente de
  `20261218000100_surveys.sql` y sumar la rama `link_table = 'signature_links'`:
  - `signature_request` / `signature_reminder`: link solo si no revocado, no vencido y
    destinatario `pending`; `params` con `documentName`, `dueDate`, `expiresAt` leídos de la
    base (no del outbox).
  - `signature_otp`: además `otp: {nonce, expiresAt}` solo si el `otp_nonce` del link sigue
    siendo el vigente y no venció (si se pidió otro código, el viejo no se manda: `failed` /
    `link_unavailable`).
  - `signature_receipt`: link si el destinatario está `signed` y dentro de los 30 días;
    `params` con `documentName`, `documentSha256`, `signedAt`.
- `email_run_automations`: en la rama `document_reminder`, para destinatarios con link
  vigente, encolar `signature_reminder` (con link) en lugar de `document_reminder`; misma
  clave `auto:...`, mismo `reminded_at`.

## 3. Token y código: flujo completo

### 3.1 Link (derivado, B4 decisión 3)

`newDerivedLink("signature")` de `src/server/links` (ya existe el propósito). 43 caracteres
base64url; la base guarda `token_nonce` y `token_hash`; el mail lleva
`/sign/<token>` (`linkUrlFor("signature", …)` en `src/server/email/worker.ts`). Rotar
`LINK_SIGNING_SECRET` invalida solo los recordatorios (que recalculan); el link ya enviado
sigue andando porque la base busca por hash. Vector fijo para el test de T2: mismo secret y
nonce que B4 §3 con `purpose = "signature"` (T2 lo calcula y lo fija en el test).

### 3.2 Código de 6 dígitos (derivado, nunca en la cola)

`src/server/links/otp.ts` (T2):

```ts
export async function deriveSignatureOtp(secret: string, otpNonce: string): Promise<string>;
// HMAC-SHA256(secret, `signature-otp:${otpNonce}`) → primeros 4 bytes como uint32 big-endian
// → mod 1_000_000 → padStart(6, "0")
export async function hashSignatureOtp(tokenHash: string, code: string): Promise<string>;
// sha256(utf8(`${tokenHash}:${code}`)) en hex
```

1. "Enviar código" (POST) → el servidor genera `otpNonce` (16 bytes), calcula el código, su
   hash con el `token_hash`, y llama a `signature_request_otp` con nonce + hash.
2. El worker de mail, al renderizar `signature_otp`, recalcula el código desde el nonce con el
   secret. **El código nunca está en `email_outbox.params` ni en la base en claro.**
3. "Verificar" (POST) → `hashSignatureOtp(sha256(token), código)` → `signature_verify_otp`.

Vida: 10 minutos, 5 intentos por código, 3 códigos por 10 min, 10 por día. Con 5 intentos sobre
10⁶ la probabilidad de acertar por código es 5·10⁻⁶; con el tope de 10 códigos por día,
5·10⁻⁵ por día y por link, y además hace falta el link.

El mail del código sale con `sendSoon(outboxId)` (B4 §7.1), no espera al cron. Si el mail queda
`suppressed` / `suppressed_env` (allowlist de staging, dominio reservado, supresión por rebote),
la página no lo sabe al instante: muestra "Te mandamos un código a j\*\*\*@d\*\*\*.com. Si no
llega en unos minutos, pedí otro o hablá con tu empresa". En local, el código se ve en Mailpit.

### 3.3 Pasos de la página

```text
GET  /sign/$token          → signature_resolve (solo lee)              → pantalla según estado
POST viewDocument          → signature_view_document → URL firmada 60s → abre el PDF (adjunto)
POST requestOtp            → signature_request_otp   → sendSoon
POST verifyOtp             → signature_verify_otp
POST sign  | POST decline  → signature_sign / signature_decline → generar constancia (§5)
```

**Un GET nunca cambia estado** (ni "visto", ni código, ni firma): los escáneres de links
(Outlook Safe Links, Mimecast, Proofpoint, antivirus) hacen GET y a veces ejecutan JS; ninguna
acción corre sola al cargar: todas son POST disparados por un clic. El "visto" se registra
recién cuando la persona pide el PDF.

## 4. Evidencia y texto de consentimiento

- El texto vive en código: `src/lib/signatures/consent.ts` (T2) con
  `CONSENT_VERSION = "2026-12-v1"` y `consentText(locale, {orgName, documentName, sha256})`
  armado desde i18n (`signaturePublic.consent.text`). La página muestra **ese mismo string**
  y lo manda entero con su SHA-256; el servidor lo **recalcula** con la misma función y rechaza
  si no coincide (`22023 consent_mismatch`): así lo guardado es exactamente lo mostrado.
- Borrador del texto (es), a revisar por el abogado (§12):
  "Declaro que recibí el documento «{documento}» enviado por {empresa}, que lo leí y que
  presto mi conformidad con su recepción y contenido. Entiendo que esta conformidad se firma
  de forma electrónica (Ley 25.506) con el código enviado a mi correo, y que se guardará una
  constancia con la huella SHA-256 del documento ({sha256 abreviado}), la fecha, la hora, mi IP
  y mi navegador."
- Nombre: obligatorio, 3 a 150 caracteres. No se exige que coincida con el legajo (nombres
  compuestos, acentos); la constancia muestra los dos.
- Hora: `now()` de Postgres. IP: `clientIp()` de `src/server/request-ip.ts` (header de
  Cloudflare). User agent: header `user-agent`, cortado a 300.

## 5. Constancia de conformidad (PDF)

- Generador: `src/server/signatures/evidence-pdf.ts` (T2) con **`pdf-lib`** (dependencia
  nueva, autorizada por la decisión del usuario). Entrada: **solo** lo que devuelve
  `signature_evidence_context` (nada del navegador). Fuente estándar Helvetica (WinAnsi); el
  texto se normaliza: caracteres fuera de WinAnsi se reemplazan por `?` (los acentos del
  español entran). A4, márgenes 50 pt, una o más páginas.
- Contenido, en el `default_locale` de la empresa (claves en el namespace `signaturePublic`,
  sección `evidence`):
  1. Título "Constancia de conformidad electrónica" + nombre y logo textual de la empresa.
  2. Documento: nombre, categoría, tamaño, fecha de envío, **SHA-256 completo** (en dos líneas
     monoespaciadas, Courier).
  3. Firmante: nombre escrito, nombre en el legajo, número de legajo, mail al que se envió
     el link y el código (completo: es la constancia de la empresa).
  4. Firma: fecha y hora (zona de la empresa y UTC), IP, user agent.
  5. Texto de consentimiento exacto, versión e idioma, y su SHA-256.
  6. Tabla de eventos (`signature_events` del destinatario, en orden): tipo, hora, IP.
  7. Pie: "Generada por HUMA el <fecha>. Id de destinatario <uuid>. Firma electrónica (Ley
     25.506, art. 5): no es firma digital." y la nota de §1 sobre el mail.
- Metadatos PDF: `Title`, `Producer = HUMA`, `CreationDate` = `signed_at`. Sin JavaScript ni
  formularios.
- Guardado: `stored_files` área `employees` (legajo del destinatario), objeto
  `{org}/employees/{employee}/{fileId}` con `upsert: false` (`uploadObject` de B3), SHA-256
  calculado en el servidor sobre los bytes generados, `scan_status = 'skipped'` (lo generamos
  nosotros), `uploaded_via = 'signature'`, y `signature_attach_evidence`.
- Cuándo: justo después de `signature_sign`, en la misma request (con `waitUntil` si existe,
  como `sendSoon`). Si falla (CPU, red, storage), el destinatario queda `signed` con
  `display_status = 'evidence_pending'` y el job de cron `signatures.evidence` (cada 5 min,
  hasta 5 por tick) llama a `signature_pending_evidence` y reintenta. Idempotente por
  `signature_attach_evidence`.
- **Verificar primero (T2):** CPU de `pdf-lib` en Workers Free (10 ms por invocación). Medir
  con `wrangler dev` un documento con 15 eventos; si pasa de 10 ms, la constancia se genera
  solo desde el cron con presupuesto propio, o hace falta Workers Paid (decisión del usuario,
  PENDIENTES). El import de `pdf-lib` es dinámico para no engordar el resto del bundle.

## 6. Mails (B4)

Kinds `signature_request`, `signature_reminder`, `signature_otp`, `signature_receipt`. Textos de
sistema (no editables) en `src/locales/{es,en}/email.ts`, claves **nuevas**
`signatureRequest.*`, `signatureReminder.*`, `signatureOtp.*`, `signatureReceipt.*`, en el
`default_locale` de la empresa. Render en `src/server/email/render.ts` (casos nuevos).

| Kind                 | Asunto (es)                                           | Cuerpo (es)                                                                                                                                                                                                                    | Botón                   |
| -------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------- |
| `signature_request`  | `{empresa} te envió un documento para tu conformidad` | "Hola {nombre}: {empresa} te envió «{documento}». Abrilo, leelo y, si estás de acuerdo, confirmá tu conformidad. El link es personal: no lo reenvíes. Vence el {fecha}." + mensaje de la empresa si hay (texto plano escapado) | "Ver documento" → link  |
| `signature_reminder` | `Recordatorio: «{documento}» espera tu conformidad`   | Igual, más corto.                                                                                                                                                                                                              | "Ver documento"         |
| `signature_otp`      | `Tu código de firma de {empresa}`                     | "Tu código es **{código}**. Vence en 10 minutos. Si no lo pediste, ignorá este mail: nadie puede firmar sin el código."                                                                                                        | —                       |
| `signature_receipt`  | `Confirmamos tu conformidad con «{documento}»`        | "Registramos tu conformidad el {fecha y hora}. Huella del documento (SHA-256): {sha256}. Podés descargar el documento y la constancia desde el link durante 30 días."                                                          | "Ver constancia" → link |

Inglés equivalente (`{company} sent you a document to acknowledge`, `Reminder: "{document}" is
waiting for your acknowledgement`, `Your {company} signing code`, `We recorded your
acknowledgement of "{document}"`). El código va solo en el cuerpo (los asuntos se ven en
notificaciones de pantalla bloqueada).

Claves de idempotencia: `sig_request:<link_id>`, `sig_remind:<recipient>:<epoch>`,
`sig_otp:<link_id>:<n>`, `sig_receipt:<recipient>`.

## 7. Servidor (T2)

### 7.1 Archivos

- `src/lib/signature-public.functions.ts` — server functions públicas (sin `authMiddleware`;
  CSRF global aplica), patrón de `survey-public.functions.ts`.
- `src/server/signatures/public.ts` — valida el token (43 chars base64url, si no `invalid` sin
  tocar la base), hashea, llama las RPCs con el cliente admin, firma la URL de 60 s.
- `src/server/signatures/service.ts` — lado empresa (envío, preview, reemisión, recordatorio,
  cancelación, offline, eventos, descargas).
- `src/server/signatures/evidence.ts` — `storeEvidence(recipientId)`: contexto → PDF → subida →
  `signature_attach_evidence`; y `runEvidenceJob(now)` para el cron.
- `src/server/signatures/evidence-pdf.ts` — `buildEvidencePdf(ctx, t): Promise<Uint8Array>` (puro).
- `src/server/signatures/errors.ts`.
- `src/server/links/otp.ts` (+ test con vector fijo).
- `src/lib/signatures/{schemas,types,consent,status}.ts` (+ tests).
- `src/lib/documents.functions.ts` — server functions de empresa (sumar; `markDocumentSignedFn`
  se reemplaza por `markDocumentSignedOfflineFn`).
- `src/server/documents/service.ts` — idem.
- `src/server/email/worker.ts` (`linkUrlFor` → `/sign/<token>`; el código OTP en el contexto de
  render), `src/server/email/context.ts` (schema del `otp`), `src/server/email/render.ts`.
- `src/server/cron/jobs.ts` — entrada `signatures.evidence` (`minute % 5 === 2`, 20 s).
- `src/security-headers.ts` — `TOKEN_PATH` suma `sign`.
- `scripts/org-lifecycle.ts` — export (§9).
- `package.json` / `bun.lock` — `pdf-lib`.

### 7.2 Server functions

| Función                                 | Método          | Permiso                           | Llama                                                                                                                                                      |
| --------------------------------------- | --------------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `resolveSignatureFn`                    | GET             | token                             | `signature_resolve`                                                                                                                                        |
| `viewSignatureDocumentFn`               | POST            | token                             | `signature_view_document` → URL firmada (también para bajar la copia firmada)                                                                              |
| `downloadSignatureEvidenceFn`           | POST            | token                             | constancia propia (solo `signed`, ventana de 30 días)                                                                                                      |
| `requestSignatureOtpFn`                 | POST            | token                             | nonce + hash → `signature_request_otp` → `sendSoon`                                                                                                        |
| `verifySignatureOtpFn`                  | POST            | token                             | `signature_verify_otp`                                                                                                                                     |
| `signDocumentFn`                        | POST            | token                             | `signature_sign` → `storeEvidence` (con `waitUntil`)                                                                                                       |
| `declineDocumentFn`                     | POST            | token                             | `signature_decline`                                                                                                                                        |
| `previewSignatureRecipientsFn`          | POST            | `documents:edit`                  | `signature_send_preview`                                                                                                                                   |
| `sendDocumentForSignatureFn`            | POST (FormData) | `documents:edit`                  | sube el PDF (capa B3) → `newDerivedLink` por destinatario → `send_document_for_signature` → `sendSoon` de cada outbox (máx. 20; el resto sale con el cron) |
| `issueSignatureLinkFn`                  | POST            | `documents:edit`                  | `issue_signature_link`                                                                                                                                     |
| `remindDocumentFn` / `cancelDocumentFn` | POST            | `documents:edit`                  | sin cambios de firma                                                                                                                                       |
| `markDocumentSignedOfflineFn`           | POST (FormData) | `documents:edit` + `records:edit` | sube el escaneo → `mark_document_signed_offline`                                                                                                           |
| `listSignatureEventsFn`                 | GET             | `documents:view`                  | `list_signature_events`                                                                                                                                    |
| `downloadFileFn` (existente)            | POST            | —                                 | kinds nuevos `signature_evidence`, `signature_offline`                                                                                                     |

Sin `LINK_SIGNING_SECRET` válido, las funciones que emiten links o códigos responden
`link_secret_missing` y no crean nada. Logs: solo `signature.<código>` e ids, nunca token, hash,
código, nombre ni mail.

## 8. Página pública `/sign/$token` (T2)

`src/routes/sign.$token.tsx` (+ `src/routeTree.gen.ts`), componentes en
`src/components/signature-public/**`, namespace i18n nuevo **`signaturePublic`**
(`src/locales/{es,en}/signaturePublic.ts` + registro). Sin sesión, `noindex`,
`<meta name="referrer" content="no-referrer">`, `Cache-Control: no-store` (global) y
`Referrer-Policy: no-referrer` (por `TOKEN_PATH`). El token se valida con regex en el loader
antes de llamar al servidor.

Pasos (una sola página, sin estado en `localStorage`):

1. Cabecera: empresa (logo de B9) y "Documento para tu conformidad". "Hola {primer nombre}" y
   el mail enmascarado.
2. Documento: nombre, mensaje, fecha límite, tamaño, SHA-256 (abreviado con "ver completo").
   Botón **"Abrir documento"** (POST; descarga el PDF desde Supabase). Hasta que no se abrió,
   los pasos siguientes están deshabilitados.
3. **"Enviarme el código"** → campo de 6 dígitos (`inputmode="numeric"`,
   `autocomplete="one-time-code"`) → "Verificar". Mensajes: enviado, inválido (quedan n),
   bloqueado (pedí otro), vencido, demasiados pedidos.
4. Con el código verificado: casilla con el **texto exacto** de consentimiento, campo
   "Nombre y apellido", botón **"Firmar conformidad"**. Al lado, "No estoy de acuerdo" →
   motivo obligatorio (3 a 1000) → "Enviar rechazo" con confirmación.
5. Final: "Listo" con fecha y hora, SHA-256, y botones "Descargar documento" y "Descargar
   constancia" (la constancia puede tardar: "Se está generando, probá en un minuto").
6. Estados: `invalid` (mismo texto para inválido / vencido / revocado / cancelado),
   `rate_limited`, `declined`, `signed_offline`, `document_changed` (pedí un link nuevo a tu
   empresa), `error`.

**Cloudflare Access:** mientras staging y producción estén detrás de Access (solo admins hasta
el lanzamiento), `/sign/*` queda detrás igual que `/s/*` y `/preboarding/*`: se prueba como
admin. Abrirlo a empleados reales es parte del lanzamiento (B10), no de B6.

## 9. Pantalla de Documentos (T3)

`src/routes/dashboard.documents.tsx` y componentes/hooks de `src/lib/documents/**`:

- "Nuevo documento" pasa a ser **"Enviar para conformidad"** (PDF obligatorio, 1 a 200
  empleados). Antes de enviar, `previewSignatureRecipientsFn`: lista quién no tiene mail
  (se excluyen con aviso) y quién recibe en el personal. Vencimiento del link (default 30
  días, o la fecha límite). Aviso fijo: "El documento no se puede cambiar después de enviarlo;
  para corregirlo, cancelá y enviá uno nuevo".
- Opción secundaria "Solo informar (sin conformidad)" → `create_document` como hoy.
- Lista por destinatario: estado (`pending`, `expired`, `signed`, `evidence_pending`,
  `declined`, `cancelled`, `signed_offline`), mail al que se envió, visto sí/no, fecha de firma.
- Detalle del destinatario: línea de tiempo de `list_signature_events` (IP/UA solo con edit),
  motivo de rechazo, descargas del original, la constancia y el escaneo.
- Acciones (`documents:edit`): Recordar (deshabilitado con `rate_limited`, muestra cuándo se
  puede de nuevo), Reenviar link (vencido o legado), Cancelar, **"Registrar firma en papel"**
  (sube el escaneo; requiere también `records:edit`; el botón no aparece sin ese permiso).
  Con `documents:view`: todo menos las acciones.
- Se elimina el botón "Marcar como firmado". Filtros por estado incluyen los nuevos.
- Textos en `src/locales/{es,en}/documents.ts` (claves **nuevas**; las viejas quedan).

## 10. Conservación, baja y exportación

- No existe borrado físico de empleados (ni RPC ni script): la baja (`complete_offboarding`)
  cambia el `stage` y no toca archivos. B6 lo deja escrito y lo protege con los triggers de
  §2.2 (estados terminales; `stored_files` inmutable; eventos y
  consentimientos append-only).
- Borrado de empresa (B10, `admin:export-org` antes de `admin:delete-org`):
  - `EXPORT_TABLES` suma `signature_events` y `signature_consents` (scope `org`) y
    `EXCLUDED_TABLES` suma `signature_links` ("tokens, nonces y códigos: nunca se exportan; el
    mail y el SHA-256 del envío están en los eventos y la constancia"). El test
    `org-lifecycle.test.ts` exige que toda tabla pública esté en una de las dos listas.
  - Los PDF originales, las constancias y los escaneos son `stored_files`: el export ya los
    baja todos (`files/employees/...`, `files/documents/...`). No cambia nada más.
  - T2 agrega al `manifest.json` del export un conteo `signatures: {signed, evidence}` para
    verificar que se exportaron todas las constancias.
- Plazos legales (2 años laboral / 10 previsional para recibos): decisión del abogado; hoy no
  se borra nada automáticamente.

## 11. Modelo de amenazas

| Amenaza                                                                   | Defensa                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Link filtrado (reenvío, logs, historial, Referer)                         | Firmar exige código enviado a la casilla en ese momento; `no-referrer` (header + meta); el token no va en logs; `no-store`; link vence; cancelar/reemitir revoca.                                                                                                      |
| Escáner de links / prefetch (Safe Links, antivirus, vista previa de chat) | El GET solo lee; "visto", código, firma y rechazo son POST con clic; las POST pasan por el CSRF global de server functions. El rate limit de resolve es alto (60/10 min) para que un escáner no bloquee a la persona.                                                  |
| Replay de la firma o del código                                           | Código de un solo uso (se borra al verificar); verificación vale 15 min y se consume al firmar/rechazar; estados terminales con trigger; idempotencia por `for update`.                                                                                                |
| Fuerza bruta del código                                                   | 5 intentos por código, 3 códigos/10 min, 10/día, 20 en la vida del link; bucket por IP (IPv6 /64); bloqueo compartido `sig_invalid`.                                                                                                                                   |
| Enumeración de tokens                                                     | 32 bytes de entropía derivada; formato inválido no toca la base; mismo `invalid` para todo; bucket `sig_invalid` por IP; no se crean filas de rate limit por hashes inexistentes.                                                                                      |
| Cambio del documento (TOCTOU)                                             | `stored_files` inmutable; trigger impide cambiar `documents.file_id`; el link guarda el SHA-256 al emitir; `signature_sign` compara el SHA-256 que vio la página con el del link y el del archivo en la misma transacción. Objeto con `upsert: false` y nombre = uuid. |
| Objeto de Storage reemplazado por fuera de la app                         | Solo la service role escribe en el bucket (B3, políticas de storage). `register_stored_file` comprueba tamaño y tipo. Riesgo residual: un operador con service role; queda el SHA-256 en la constancia y el audit log para detectarlo.                                 |
| Mostrar el PDF en el origen de la app (XSS por PDF)                       | Nunca: URL firmada de 60 s en el dominio de Supabase, como adjunto (regla B3).                                                                                                                                                                                         |
| Suplantación por la empresa (marca "firmado")                             | No existe más la marca manual sin prueba; `signed_offline` exige escaneo, dos permisos y auditoría; `signed` solo desde `signature_sign` (service role, token + código).                                                                                               |
| Empleado sin acceso a su mail laboral / mail cambiado                     | `signer_email` queda fijo; para cambiarlo la empresa reemite (revoca el anterior, evento y auditoría).                                                                                                                                                                 |
| Fuga de datos en la página pública                                        | Antes del código solo primer nombre y mail enmascarado; nunca legajo, CUIL ni otros documentos.                                                                                                                                                                        |
| Mail del código en notificaciones                                         | El código no va en el asunto.                                                                                                                                                                                                                                          |
| Abuso de mails (empresa manda a muchos)                                   | 200 por envío; recordatorio 1/h y 3/día por destinatario; reemisión 5/día; topes por destinatario de B4 siguen en los mails de usuario.                                                                                                                                |
| Lectura de la base                                                        | Solo hashes de token y de código; el código vive 10 min. Con acceso a la base y al `token_hash`, el código (10⁶) se puede probar offline: aceptado (quien lee la base ya ve todo); mitigado por la vida corta.                                                         |

## 12. Textos legales (para el usuario y su abogado, no para un agente)

T2 y T3 agregan claves nuevas con texto **BORRADOR** y el comentario
`// DRAFT_LEGAL: pendiente de revisión legal (B6)`:

1. Texto de consentimiento (§4) en es/en.
2. Pie de la constancia (§5.7) y la explicación del valor probatorio (§1).
3. Aviso de la página pública sobre datos tratados (IP, navegador, hora) y su finalidad.
4. `src/routes/security.tsx` y `src/routes/privacy.tsx` **no se tocan** (los textos legales se
   cambian en B10); el abogado decide qué agregar ahí.

## 13. Costura de proveedor (barata, sin implementar)

`src/server/signatures/method.ts` exporta `type SignatureMethod = "huma_electronic"` y la
constancia guarda `method` en `signature_events.data` del `signed`. Si algún día se suma firma
digital con un certificador, entra como otro método con su propia tabla; no se crean
interfaces vacías ni columnas de proveedor ahora.

## 14. Archivos exclusivos por tarea

| Tarea                        | Archivos                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T0                           | `docs/B6-DESIGN.md`, `docs/plan/B6-firma.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| T1 DB                        | `supabase/migrations/20261219000000_signatures_enums.sql`, `supabase/migrations/20261219000100_signatures.sql`, `supabase/tests/database/34_signatures_rls.test.sql`, `35_signatures_rpcs.test.sql`, `36_signatures_public.test.sql`, y ediciones en `12_files_rls.test.sql` y `15_documents.test.sql` (solo lo que toca `mark_document_signed` y el check de `signed_on`).                                                                                                                                                                                                                                                                                                                                    |
| T2 servidor + página pública | `src/server/signatures/**`, `src/server/links/otp.ts` (+ test), `src/lib/signatures/**`, `src/lib/signature-public.functions.ts`, `src/lib/documents.functions.ts`, `src/server/documents/service.ts`, `src/lib/files/**` solo si hace falta el kind de descarga, `src/server/email/{worker,context,render}.ts` (+ tests), `src/locales/{es,en}/email.ts` (claves nuevas), `src/server/cron/jobs.ts` (una entrada), `src/security-headers.ts` (`TOKEN_PATH`), `scripts/org-lifecycle.ts` y `scripts/export-org.ts` (manifest), `package.json`, `bun.lock`, `src/routes/sign.$token.tsx`, `src/routeTree.gen.ts`, `src/components/signature-public/**`, `src/locales/{es,en}/signaturePublic.ts` y su registro. |
| T3 Documentos                | `src/routes/dashboard.documents.tsx`, `src/lib/documents/**`, componentes nuevos `src/components/documents/**`, `src/locales/{es,en}/documents.ts` (claves nuevas). Sin rutas nuevas.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| T4 e2e                       | Sin archivos de producto. Prueba manual en el navegador integrado con stack privado + Mailpit: dos destinatarios, uno firma (abre, pide código, código incorrecto 2 veces, correcto, firma, constancia en el legajo con el SHA-256 correcto), el otro rechaza; recordatorio (y el 2º en la misma hora da `rate_limited`); cancelar (el link pasa a `invalid`); GET repetido del link no cambia nada (eventos iguales); POST directo a `signDocumentFn` sin código → rechazado; firma offline con escaneo; perfiles owner / `documents:view` / sin acceso (403); `admin:export-org` incluye constancias y eventos. Reporte con evidencia.                                                                       |

T2 hace servidor y página pública juntos porque comparten tipos y schemas; T3 puede arrancar en
paralelo con T2 una vez que T1 está mergeado en la rama, tocando solo sus archivos.

## 15. Variables de entorno

Ninguna nueva: `LINK_SIGNING_SECRET`, `APP_URL`, `APP_ENV` y la configuración de mail de B4.

## 16. Desvíos de la implementación (T1/T2)

- `documents_file_immutable` permite pasar `signature_required` de false a true cuando el documento ya tiene archivo: lo necesita `send_document_for_signature` al reutilizar la fila del documento.
- `document_rows` expone además `link_viewed_at` (vía `private.sig_link_info`) para que la UI muestre "abierto" sin otra consulta.
- RPC extra `public.signature_evidence_file(p_token_hash, p_ip)` (service_role, con rate limit): la página pública descarga la constancia con el mismo token, sin sesión.
- Destinatarios ya firmados antes de B6 quedan con `signed_at` (backfill) y sin constancia: no hay evidencia que reconstruir.
- `src/lib/documents/hooks.ts` (archivo de T3): `markSigned` queda rechazando siempre hasta que T3 reemplace el botón, porque `mark_document_signed` se eliminó.
- El escaneo en papel (`mark_document_signed_offline`) acepta los mismos tipos que el preboarding (PDF o imagen).
- El código OTP no aparece en el asunto del mail (notificaciones en pantalla bloqueada).
- Pendiente fuera de T1/T2: manifiesto `signatures: {signed, evidence}` de export-org.

## 17. Desvíos de la implementación (T3)

- Archivos fuera de la lista de T3, mínimos e imprescindibles para la pantalla: `src/lib/files/{types,mapping,mapping.test,hooks}.ts` (estados `declined` / `signed_offline` / `evidence_pending`, columnas B6 de `document_rows` en `DocumentRow`, kinds de descarga `signature_evidence` / `signature_offline`), `src/lib/files.functions.ts` y `src/server/files/service.ts` (el enum del kind de descarga; la RPC ya los aceptaba).
- `evidence_pending` se toma de `document_rows.display_status` (la vista no expone si la firma fue electrónica); en el cliente solo se re-deriva `expired` (fecha límite o link vencido).
- "Reenviar link" también aparece en filas pendientes con PDF y sin link (legadas o "solo informar"): `issue_signature_link` las pasa a `signature_required`.
- Pendiente fuera de T3: `src/locales/*/humi.ts` (la guía de Humi todavía describe "Marcar firmado") y `ORG_NOTIFICATION_KINDS` (descarta `document_signed` / `document_declined`).
