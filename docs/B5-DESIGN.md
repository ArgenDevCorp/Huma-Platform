# B5 — Diseño congelado: encuestas reales

Contrato de la T0 de [`docs/plan/B5-encuestas.md`](./plan/B5-encuestas.md). Las tareas T1 a T10
lo siguen al pie de la letra; si algo no cierra contra el código, se describe en el reporte de
la tarea y no se improvisa. Gana sobre el borrador "Modelo de datos" del plan donde difieren
(los desvíos están marcados **[desvío]** con su motivo).

Relevado sobre `feat/b5-surveys` = `main` en `ed7bed1` (B4, B9, B10 y B11 mergeados). Última
migración existente: `20261217000000_antivirus.sql`; último test pgTAP: `29_antivirus`. Si al
empezar T1 hay migraciones o tests posteriores (otro bloque mergeado), T1 corre los timestamps
y números de §2 hacia adelante manteniendo el orden y lo dice en su reporte.

## 0. Decisiones de entrada (tomadas sin el usuario, según el plan)

| Tema                              | Valor congelado                                                                                                                                                                                                                  |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Texto legal de anonimato          | **Borrador** en claves i18n nuevas marcadas `DRAFT_LEGAL` (§10). Bloquea el lanzamiento a clientes hasta que el usuario y su abogado lo aprueben (PENDIENTES-USUARIO, sección B5). El código no depende del texto final.         |
| Palabra "IA"                      | Se saca y se dice "resumen automático" (default del plan). Claves nuevas en T7.                                                                                                                                                  |
| Encuestas del ciclo de vida       | **Sí, desactivables por empresa** (default del plan): tabla `survey_settings` (§2.2), ambas en `true` si no hay fila. No hay backfill: solo invitan a ingresos/salidas posteriores a la apertura de la campaña continua.         |
| Mail personal sin mail laboral    | **No.** Solo `employees.work_email`. La pantalla de lanzar muestra cuántos quedan afuera.                                                                                                                                        |
| Encuestas no anónimas             | **No.** No existe ningún camino que guarde `employee_id` junto a una respuesta.                                                                                                                                                  |
| Página pública: una o todas       | **Todas las preguntas en una sola página**, agrupadas por dimensión, con un único envío. Motivo: sin borradores en el servidor (nada que vincule respuestas parciales a un token), funciona sin JS de navegación, más accesible. |
| Resultados con la campaña abierta | **[desvío]** Solo participación (con mínimo de 5). Los resultados (`survey_results`) se calculan **solo con la campaña cerrada** (§4.3, ataque de diferencias en el tiempo). T8 cierra la campaña antes de mirar el informe.     |

## 1. Modelo de anonimato (validado contra las decisiones 1 a 4)

**Qué se guarda.** `survey_responses` no tiene `employee_id`, `invitation_id`, ni timestamp:
solo `submitted_on date` (fecha local de la empresa), el segmento congelado (área, sede, banda
de antigüedad) y las respuestas. El id es `gen_random_uuid()` (no una identidad secuencial que
revele el orden de llegada). La invitación solo pasa a `responded = true` (sin hora). Ninguna
tabla tiene `updated_at` que se mueva al responder.

**Quién lee.** `survey_invitations` y `survey_responses` no tienen ninguna política de `select`
y `revoke select` explícito a `authenticated`/`anon`. Ni el owner las lee. Solo salen agregados
por `survey_participation` y `survey_results` (security definer), que aplican la supresión.
El export por empresa (B10, `scripts/org-lifecycle.ts`) exporta `survey_responses` (es dato
anónimo de la empresa) y **excluye** `survey_invitations` (va a `EXCLUDED_TABLES` con motivo
"vincula personas con campañas; los tokens no se exportan").

**Qué no se audita.** `survey_submit` no escribe `audit_log` ni eventos. `launch_survey`,
`close_survey`, `cancel_survey`, `upsert/archive_survey_template`, `set_analytics_goals`,
`save_survey_settings` sí (solo ids y conteos, nunca respuestas). Logs del Worker: solo
`survey.<código>` e ids de campaña, nunca token, hash ni empleado.

**Supresión (decisión 2), algoritmo exacto de `private.survey_suppress`:**

1. `n_total` = respuestas de la campaña (o del período, §4.4). Si `n_total < 5` → la RPC
   devuelve `{"status": "insufficient", "minGroup": 5}` y nada más.
2. Por pregunta: si `n_question < 5` (preguntas opcionales sin responder) → la pregunta va como
   `{"id", "suppressed": true}` sin distribución.
3. Con corte (`department` | `location` | `tenure`): se agrupa por el valor congelado (null →
   grupo `"none"`). **Primaria:** se oculta todo grupo con `n_group < 5`. **Secundaria:** mientras
   los ocultos sean exactamente uno, **o** la suma de los ocultos sea `< 5` y haya algún grupo
   visible, se oculta además el grupo visible más chico (empate: el de id menor). Así nunca se
   puede deducir un grupo restando del total. Se aplica primero a nivel de grupo (con `n_group`)
   y después, dentro de cada grupo visible, por pregunta con el mismo criterio sobre
   `n_question_group` (una pregunta oculta en un grupo arrastra la oculta en el grupo visible
   más chico para esa pregunta).
4. Los grupos ocultos se devuelven solo como `{"key": null, "suppressed": true}` y se cuentan
   (`hiddenGroups: n`), **sin** su id ni su nombre, para no revelar que existe un área chica.
5. Un solo corte por vez; la firma no admite cruces.

**Comentarios (decisión 3).** Preguntas `text`: solo si `n_question >= 5` (en el total, nunca
por grupo), sin ningún atributo, en orden aleatorio (`order by gen_random_uuid()`), recortados
a 1000 caracteres, y como máximo 200 por pregunta. Nunca en cortes.

**Exportar (decisión 4).** `exportSurveyResultsCsvFn` arma el CSV a partir del mismo jsonb de
`survey_results` (pregunta × grupo × favorable/neutral/desfavorable/n), con los mismos ocultos
(celda `"—"`), neutralización `= + - @`, tab y CR con el helper existente de CSV (T2 lo busca
con `grep -rn "neutraliz\|csvCell" src/lib`; si no hay uno compartido, lo crea en
`src/lib/surveys/csv.ts`). Sin comentarios en el CSV. Nunca filas por persona.

**Límites honestos (van al texto legal en borrador).** (a) Invitación y respuesta se escriben
en la misma transacción: un análisis forense de la base (orden físico, WAL, xmin) podría
vincularlas; HUMA no guarda el vínculo pero no garantiza anonimato frente a eso. (b) Los
recordatorios (`email_outbox`) muestran a quién no había respondido en una fecha; las
filas de outbox solo las ve el owner/admin por `list_email_outbox` y se purgan a los 90 días.
(c) `private.rate_limits` guarda buckets por hash de token con ventana horaria: T1 los nombra
`sv:...` y la purga existente los borra al vencer la ventana. (d) Diferencias entre campañas
con audiencias casi iguales (por ejemplo "toda la empresa" y "toda menos un área") no se
pueden impedir del todo: la pantalla de lanzar (T4) avisa si la audiencia difiere en menos de 5
personas de otra campaña de la misma categoría en los últimos 90 días (lo calcula
`launch_survey` y lo devuelve como `warning`; no bloquea).

**[desvío, revisión de seguridad de datos]** `launch_survey` ya no confía en los `tokenHash` que
manda quien lo llama: el Worker primero registra el conjunto exacto de invitaciones con la clave
secreta (`survey_stage_invites(p_organization_id, p_invites)`, solo `service_role`, guarda el
SHA-256 del jsonb en `private.survey_staged_invites`, vence a los 15 minutos) y `launch_survey`
solo acepta un conjunto registrado para esa organización (lo consume; si no, `42501`). Sin esto,
un miembro con `surveys:edit` que llama la RPC con su propio token elegía los tokens: podía
responder por los demás, leer las respuestas de una persona por resta y ver quién respondió con
`survey_resolve`. Lo cubre `31_surveys_rpcs`.

## 2. Migración y tests

Dos archivos (T1):

- **`supabase/migrations/20261218000000_surveys_enums.sql`** — solo
  `alter type public.email_kind add value if not exists 'survey_invitation';` y
  `... 'survey_reminder';`. Va aparte porque un valor nuevo de enum no se puede usar en la
  misma transacción en la que se agrega.
- **`supabase/migrations/20261218000100_surveys.sql`** — todo lo demás.

Tests pgTAP (T1): **`30_surveys_rls.test.sql`**, **`31_surveys_rpcs.test.sql`**,
**`32_surveys_public.test.sql`**, **`33_surveys_results.test.sql`**. Los 00 a 29 no se tocan y
pasan sin cambios (en particular `00_security_lint`: todas las RPCs nuevas con `p_org` dan
`42501` con el resto de los argumentos en null; las de service role no tienen `p_org`).

### 2.1 Tipos

```sql
create type public.survey_source as enum ('huma', 'custom');
create type public.survey_kind as enum ('one_off', 'lifecycle_onboarding', 'lifecycle_exit');
create type public.survey_status as enum ('open', 'closed', 'cancelled');
create type public.survey_tenure_band as enum ('lt_1y', 'y1_3', 'gt_3y');
```

**[desvío]** Sin estado `draft`: lanzar crea la campaña ya abierta (`opens_at` puede ser futuro;
entonces la página pública responde `not_open` hasta esa hora). Un borrador sin invitaciones no
aporta nada que no dé una plantilla.

### 2.2 Tablas

Todas con `organization_id uuid not null references public.organizations (id) on delete cascade`,
`unique (organization_id, id)`, `enable` + `force row level security`.

**`survey_templates`** — `select` para `private.can_access(organization_id, 'surveys', 'view')`.
`id uuid pk default gen_random_uuid()`, `source survey_source not null`,
`huma_key text null check (huma_key ~ '^[a-z0-9_-]{1,40}$')` (`check ((source = 'huma') = (huma_key is not null))`),
`category_key text not null check (category_key in ('pulse','climate','training','events','lifecycle'))`,
`name text not null check (length(trim(name)) between 1 and 120 and name !~ '[\r\n]')`,
`description text null check (length(description) <= 500)`,
`questions jsonb not null check (private.survey_questions_valid(questions))`,
`archived_at timestamptz null`, `created_by uuid null references auth.users on delete set null`,
`created_at`, `updated_at timestamptz not null default now()`.
`unique (organization_id, huma_key)` (una sola copia editable por plantilla HUMA y empresa).
Índice `(organization_id, archived_at, updated_at desc)`.

**`survey_campaigns`** — `select` para `can_access(organization_id, 'surveys', 'view')`.
`id`, `template_id uuid null` + `foreign key (organization_id, template_id) references survey_templates (organization_id, id) on delete set null (template_id)`,
`kind survey_kind not null default 'one_off'`, `name` (mismo check que plantillas),
`category_key` (mismo check), `audience jsonb not null check (private.survey_audience_valid(audience))`,
`questions jsonb not null check (private.survey_questions_valid(questions))` (copia congelada),
`status survey_status not null default 'open'`, `opens_at timestamptz not null default now()`,
`closes_at timestamptz null` (null solo para lifecycle; `check ((kind = 'one_off') = (closes_at is not null))`),
`check (closes_at is null or closes_at > opens_at + interval '1 hour')`,
`check (closes_at is null or closes_at <= opens_at + interval '90 days')`,
`closed_at timestamptz null` (`check ((status = 'open') = (closed_at is null))`),
`reminder_offsets_days smallint[] not null default '{3}'` (`check (cardinality <= 3)`, cada valor 1..30; lifecycle usa `'{}'`, §4.4),
`invited_count integer not null default 0 check (invited_count >= 0)`,
`excluded_no_email integer not null default 0`, `created_by`, `created_at`.
Índice parcial único `(organization_id, kind) where kind <> 'one_off' and status = 'open'`.
Índices `(organization_id, created_at desc)`, `(status, closes_at) where status = 'open'`.

**`survey_invitations`** — **sin política**, `revoke all ... from anon, authenticated`.
`id`, `campaign_id uuid not null` + FK compuesta a `survey_campaigns (organization_id, id) on delete cascade`,
`employee_id uuid not null` + FK compuesta a `employees (organization_id, id) on delete cascade`,
`token_nonce text not null check (token_nonce ~ '^[A-Za-z0-9_-]{22}$')`,
`token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$')`,
`expires_at timestamptz not null`, `responded boolean not null default false`,
`reminders_sent smallint not null default 0 check (reminders_sent between 0 and 3)`,
`last_reminded_at timestamptz null`, `revoked_at timestamptz null`, `created_at`.
`unique (campaign_id, employee_id)`. Índice `(campaign_id) where not responded and revoked_at is null`.
**[desvío]** Sin `sent_at`: el estado del envío vive en `email_outbox` (B4); duplicarlo daría
un timestamp más por persona.

**`survey_responses`** — **sin política**, `revoke all ... from anon, authenticated`.
`id uuid pk default gen_random_uuid()`, `campaign_id` + FK compuesta `on delete cascade`,
`submitted_on date not null`, `department_id uuid null`, `location_id uuid null`,
`tenure_band survey_tenure_band not null`,
`answers jsonb not null check (jsonb_typeof(answers) = 'object' and pg_column_size(answers) <= 32768)`.
**Sin** FK a departments/locations (si se borra un área, el segmento queda como id huérfano y se
muestra como "área eliminada"; una FK con `set null` cambiaría resultados viejos).
**[desvío]** El segmento va en columnas y no en `segment jsonb`: permite agrupar con índices y
checks de tipo. Índice `(campaign_id, submitted_on)`.

**`survey_settings`** **[desvío: nueva]** — `select` para `can_access(..., 'surveys', 'view')`.
`organization_id uuid pk`, `lifecycle_onboarding_enabled boolean not null default true`,
`lifecycle_exit_enabled boolean not null default true`, `updated_by`, `updated_at`.
Sin fila = ambas activas.

**`analytics_goals`** — `select` para `can_access(organization_id, 'analytics', 'view')`.
`organization_id uuid pk`, `favorability_target smallint not null default 70 check (between 0 and 100)`,
`enps_target smallint not null default 20 check (between -100 and 100)`, `updated_by`, `updated_at`.
Sin fila = defaults (70 / +20, los de `DEFAULT_GOALS` de hoy).

**Cambios a B4** (en la misma migración, `create or replace` / `alter`):

- `email_outbox`: reemplazar los checks `link_table in ('invitations','preboarding_links','survey_invitations')`
  y `link_purpose in ('invitation','preboarding','survey')` (drop + add constraint con el mismo nombre).
- `email_render_context(uuid)`: misma firma, cuerpo copiado de `20261211000000_email.sql` más una
  rama `elsif o.link_table = 'survey_invitations'` que devuelve el link solo si la invitación no
  está revocada ni respondida, no venció y la campaña está `open`; además `params` incluye
  `campaignName` y `closesAt` (leídos de la campaña, no del outbox). Si no hay link válido, el
  worker marca `failed`/`link_unavailable` como hoy.

### 2.3 Helpers privados

- `private.survey_questions_valid(q jsonb) returns boolean` (immutable): array de 1 a 60
  objetos `{id, type, text, dimension?, required?, tone?}`; `id ~ '^[a-z0-9_-]{1,40}$'` único;
  `type in ('scale','nps','text','yes_no')`; `text` 1..300 sin `\r\n`; `dimension` en la lista
  de §5.1 o ausente; `tone in ('positive','negative')` o ausente.
- `private.survey_audience_valid(a jsonb) returns boolean`: `{"type": "all"}`,
  `{"type": "departments"|"locations", "ids": [uuid, 1..50]}` o
  `{"type": "recent_hires", "days": 1..365}`, o `{"type": "lifecycle"}` (solo lifecycle).
- `private.survey_answers_valid(questions jsonb, answers jsonb) returns boolean`: claves ⊆ ids;
  toda pregunta `required` presente; `scale` entero 1..5, `nps` entero 0..10, `yes_no` boolean,
  `text` string 1..2000 (se guarda con `trim`); nada más.
- `private.survey_tenure_band(hire date, today date)`: `< 1 año` → `lt_1y`, `1..3` → `y1_3`, `> 3` → `gt_3y`.
- `private.survey_in_audience(org, campaign_audience jsonb, employee_id) returns boolean`:
  empleado de `org`, `stage in ('onboarding','active')`, `work_email is not null`, y el filtro.
- `private.survey_suppress(...)`: algoritmo de §1 (T1 elige la firma interna).

### 2.4 RPCs para `authenticated` (`security definer`, `set search_path = ''`, permiso primero, `revoke ... from public, anon`)

| Firma                                                                                                                                                                  | Permiso          | Notas                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `upsert_survey_template(p_org uuid, p_id uuid, p_payload jsonb, p_ip inet default null) returns uuid`                                                                  | `surveys:edit`   | `p_id` null = crear. `p_payload`: `{name, description, categoryKey, questions, humaKey?}`. Con `humaKey` y sin `p_id`: crea la copia de empresa (o devuelve la existente). Audita `survey_template.created/updated`.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `archive_survey_template(p_org uuid, p_id uuid, p_ip inet default null) returns void`                                                                                  | `surveys:edit`   | Audita `survey_template.archived`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `survey_launch_preview(p_org uuid, p_audience jsonb) returns jsonb`                                                                                                    | `surveys:edit`   | `{"eligible": [employee_id...], "excludedNoEmail": n, "warning": null\|"similar_audience"}`. Solo ids (el Worker los necesita para generar los tokens; la UI recibe solo los conteos).                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `launch_survey(p_org uuid, p_payload jsonb, p_invites jsonb, p_ip inet default null) returns jsonb`                                                                    | `surveys:edit`   | `p_payload`: `{templateId, name, categoryKey, questions, audience, opensAt, closesAt, reminderOffsetsDays}`. `p_invites`: `[{employeeId, tokenNonce, tokenHash}]` (5 a 1000). Valida cada empleado con `survey_in_audience` (`42501` si alguno es ajeno, inactivo, sin mail o fuera), que el conjunto sea **exactamente** el elegible (si no, `P0001 'audience_changed'`: el Worker reintenta una vez con un preview nuevo), menos de 5 → `P0001 'audience_too_small'`. `expires_at = closes_at`. Encola un `survey_invitation` por invitación (§3). Devuelve `{campaignId, invited, excludedNoEmail, warning}`. Audita `survey.launched` con `{invited}`. |
| `close_survey(p_org uuid, p_campaign uuid, p_ip inet default null) returns void`                                                                                       | `surveys:edit`   | Solo `open` → `closed`, `closed_at = now()`. Revoca las invitaciones no respondidas (`revoked_at`). Audita.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `cancel_survey(p_org uuid, p_campaign uuid, p_ip inet default null) returns void`                                                                                      | `surveys:edit`   | `open` → `cancelled`; **borra** las respuestas y las invitaciones de la campaña (una campaña cancelada no muestra resultados nunca y no tiene sentido retener respuestas). Audita `survey.cancelled` con `{deletedResponses}`.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `list_survey_campaigns(p_org uuid) returns table (id, name, kind, category_key, status, opens_at, closes_at, closed_at, invited_count, excluded_no_email, created_at)` | `surveys:view`   | **[desvío]** Agregado: la tabla ya es legible, pero así la lista no depende de RLS para el orden y el filtro de canceladas; `invited_count` se muestra siempre (no revela respuestas).                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `survey_participation(p_org uuid, p_campaign uuid, p_cut text default 'none') returns jsonb`                                                                           | `surveys:view`   | `{"invited", "responded", "rate", "groups": [{key, invited, responded}]}`. `responded` < 5 → `null` (se muestra "menos de 5"). Grupos por el atributo **actual** del invitado (no hay segmento sin respuesta), con la supresión de §1 sobre `invited`. Lifecycle: solo totales.                                                                                                                                                                                                                                                                                                                                                                            |
| `survey_results(p_org uuid, p_campaign uuid, p_cut text default 'none', p_period text default null) returns jsonb`                                                     | `surveys:view`   | Solo `closed` (one-off) o un período cerrado (lifecycle, §4.4); si no → `{"status": "not_closed"}`. Forma en §4.3.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `save_survey_settings(p_org uuid, p_patch jsonb, p_ip inet default null) returns void`                                                                                 | `surveys:edit`   | `{lifecycleOnboardingEnabled?, lifecycleExitEnabled?}`. Desactivar cierra la campaña continua abierta de ese tipo. Audita.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `set_analytics_goals(p_org uuid, p_favorability integer, p_enps integer, p_ip inet default null) returns void`                                                         | `analytics:edit` | Upsert. Audita `analytics_goals.updated`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

Errores como B2/B3: `42501` sin permiso o fila ajena, `P0002` no encontrada en la empresa,
`22023` payload inválido, `P0001` con mensaje-código (`audience_too_small`, `audience_changed`,
`campaign_not_open`, `lifecycle_already_open`). Mapeo en `src/server/surveys/errors.ts`
(mismo patrón que `src/server/people/errors.ts`).

### 2.5 RPCs solo para `service_role` (sin `p_org`, `revoke ... from public, anon, authenticated`)

| Firma                                                                                                                                                         | Uso                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `survey_resolve(p_token_hash text, p_ip inet) returns jsonb`                                                                                                  | Rate limit antes de buscar: `rate_limit_hit('sv:resolve:ip:'\|\|ip, 60, 600)` y, solo si el hash nombra una invitación, `'sv:resolve:tok:'\|\|hash, 60, 3600` (hashes aleatorios no crean filas, como `preboarding_resolve`). Devuelve `{"status": "open", "org": {displayName, logoPath}, "campaign": {name, closesAt}, "questions": [...]}` o `{"status": "responded"\|"closed"\|"not_open"\|"invalid"\|"rate_limited"}`. Inválido, vencido, revocado y cancelado → `invalid` (mismo mensaje). **Nunca** nombre, mail ni área de la persona.                                     |
| `survey_submit(p_token_hash text, p_answers jsonb, p_ip inet) returns jsonb`                                                                                  | Rate limit `'sv:submit:ip:'\|\|ip, 20, 3600` y `'sv:submit:tok:'\|\|hash, 5, 3600`. `select ... for update` de la invitación; valida: existe, no revocada, no vencida, `responded = false`, campaña `open` y `now()` entre `opens_at` y `closes_at`, `survey_answers_valid` contra la copia. Inserta la respuesta con el segmento leído del empleado **en ese momento** y `submitted_on = private.org_today(org)`, y pone `responded = true`, en la misma transacción. Devuelve `{"status": "ok"\|...}` con los mismos estados que resolve más `"invalid_answers"`. Sin auditoría. |
| `survey_due_reminders(p_now timestamptz default now(), p_limit integer default 200) returns integer`                                                          | Encola `survey_reminder` para invitaciones de campañas `open` sin responder ni revocar, con `reminders_sent < cardinality(reminder_offsets_days)` y `closes_at - offset[reminders_sent+1] días <= p_now`; incrementa `reminders_sent`, `last_reminded_at`. No necesita el secret: el link se recalcula del `token_nonce` al renderizar. Devuelve cuántos encoló.                                                                                                                                                                                                                   |
| `survey_close_expired(p_now timestamptz default now()) returns integer`                                                                                       | Campañas `open` con `closes_at <= p_now` → `closed` (igual que `close_survey`, auditoría con `actor` null).                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `survey_lifecycle_due(p_now timestamptz default now(), p_limit integer default 100) returns table (organization_id uuid, campaign_id uuid, employee_id uuid)` | Abre, si falta y la empresa lo tiene activo, la campaña continua de cada tipo desde la plantilla HUMA (`huma_key` `lifecycle-onboarding` / `lifecycle-exit`, §5.2) y devuelve a quién invitar: **onboarding** = `hire_date + 30 = org_today` o pasado hasta 7 días, `hire_date + 30 >= opens_at::date`, stage `onboarding`/`active`, con mail, sin invitación en esa campaña; **exit** = evento `offboarding_started` con `created_at >= opens_at`, stage `offboarding`, con mail, sin invitación.                                                                                 |
| `survey_issue_lifecycle_invites(p_items jsonb) returns integer`                                                                                               | `[{campaignId, employeeId, tokenNonce, tokenHash}]`; re-valida cada uno con las mismas reglas que `survey_lifecycle_due`, inserta con `expires_at = now() + 21 days` (`on conflict (campaign_id, employee_id) do nothing`), suma `invited_count` y encola `survey_invitation`.                                                                                                                                                                                                                                                                                                     |

## 3. Mails (cola y cron de B4)

- Kinds nuevos: `survey_invitation`, `survey_reminder` (`email_kind`). Plantillas de sistema
  (no editables) en el namespace `email` (claves nuevas `surveyInvitation.*`,
  `surveyReminder.*`), en el `default_locale` de la empresa, con el nombre de la campaña, la
  fecha de cierre y el botón con el link. Texto: "Tus respuestas son anónimas: <empresa> ve solo
  resultados de grupos de 5 personas o más".
- Encolado **dentro de la RPC** con `private.email_enqueue(org, 'survey_invitation',
'survey_invitation', null, 'employee', employee_id, e.work_email, jsonb_build_object('campaignId', c.id),
'survey_invitations', inv.id, 'survey', key, false)`. `p_enforce_quota = false` **[desvío
  respecto de B4 §2.3]**: una campaña de 300 personas no puede fallar a mitad por el tope de
  500/día; el tamaño ya está acotado (1000 por campaña) y los recordatorios son como máximo 3.
- `idempotency_key`: `survey:<invitation_id>:invite` y `survey:<invitation_id>:reminder:<n>`.
- `src/server/email/worker.ts`: `linkUrlFor("survey", appUrl, token)` →
  `new URL(`/s/${encodeURIComponent(token)}`, appUrl)`. `LinkPurpose` ya incluye `"survey"`.
- No se llama `sendSoon` por invitación: la cola sale con `email.drain` (50 por minuto).
  En local, `bun run cron:tick`.
- Límite real del plan gratis de Resend (100 mails/día): una campaña de más de ~90 personas
  tarda más de un día en salir (los 429 reintentan con backoff). La pantalla de lanzar (T4)
  muestra el aviso cuando `invited > 90` y `APP_ENV !== 'production'` no lo cambia. Ver
  PENDIENTES.

**Cron** (`src/server/cron/jobs.ts`, una entrada nueva por T2):

```ts
{ name: "surveys.tick", shouldRun: (now) => now.getUTCMinutes() % 15 === 5, budgetMs: 20_000,
  run: (now) => runSurveyTick(defaultSurveyTickDeps(), now) }
```

Antes de `email.drain` en el array (lo que encola sale en el mismo tick). `runSurveyTick`
(`src/server/surveys/tick.ts`): `survey_close_expired` → `survey_due_reminders` →
`survey_lifecycle_due` → genera `newDerivedLink("survey")` por fila → `survey_issue_lifecycle_invites`.
Errores por paso capturados; log `survey.tick {closed, reminded, lifecycle}`.

## 4. Servidor (T2)

### 4.1 Archivos y server functions

`src/lib/surveys.functions.ts` (con `authMiddleware`, zod de `src/lib/surveys/schemas.ts`),
`src/lib/survey-public.functions.ts` (sin auth, patrón de `preboarding.functions.ts`),
servicios en `src/server/surveys/`.

| Server function                                | Método   | Llama                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `listSurveyTemplatesFn`                        | GET      | `select` de `survey_templates` no archivadas + catálogo HUMA de código (`src/lib/surveys/catalog.ts`) marcando cuáles ya tienen copia.                                                                                                                                                                      |
| `upsertSurveyTemplateFn`                       | POST     | `upsert_survey_template`                                                                                                                                                                                                                                                                                    |
| `archiveSurveyTemplateFn`                      | POST     | `archive_survey_template`                                                                                                                                                                                                                                                                                   |
| `previewSurveyAudienceFn`                      | POST     | `survey_launch_preview` → devuelve **solo** `{eligible: n, excludedNoEmail, warning}`                                                                                                                                                                                                                       |
| `launchSurveyFn`                               | POST     | preview → `newDerivedLink("survey")` por elegible → `launch_survey` (reintenta una vez si `audience_changed`)                                                                                                                                                                                               |
| `closeSurveyFn` / `cancelSurveyFn`             | POST     | `close_survey` / `cancel_survey`                                                                                                                                                                                                                                                                            |
| `listSurveyCampaignsFn`                        | GET      | `list_survey_campaigns` + `survey_participation(…, 'none')` por campaña abierta                                                                                                                                                                                                                             |
| `getSurveyParticipationFn`                     | GET      | `survey_participation(org, campaign, cut)`                                                                                                                                                                                                                                                                  |
| `getSurveyResultsFn`                           | GET      | `survey_results` (actual y la campaña cerrada anterior de la misma plantilla/categoría) → `analyzeAggregated` (§4.3)                                                                                                                                                                                        |
| `exportSurveyResultsCsvFn`                     | GET      | `survey_results` → CSV (§1)                                                                                                                                                                                                                                                                                 |
| `getSurveySettingsFn` / `saveSurveySettingsFn` | GET/POST | `survey_settings` / `save_survey_settings`                                                                                                                                                                                                                                                                  |
| `getAnalyticsClimateFn`                        | GET      | exige `analytics:view` **y** `surveys:view` (si falta el segundo devuelve `{status: "forbidden_surveys"}`, no 403, para que Analytics muestre el resto); última campaña `climate` one-off cerrada con `audience.type = 'all'` → `survey_results(…, 'department')` → `ClimateSummary`; más `analytics_goals` |
| `setAnalyticsGoalsFn`                          | POST     | `set_analytics_goals`                                                                                                                                                                                                                                                                                       |
| `resolveSurveyFn` (pública)                    | GET      | hash del token → `survey_resolve` con `clientIp()`                                                                                                                                                                                                                                                          |
| `submitSurveyFn` (pública)                     | POST     | hash → `survey_submit`                                                                                                                                                                                                                                                                                      |

Las públicas: token validado con `^[A-Za-z0-9_-]{43}$` antes de hashear (si no matchea →
`invalid` sin tocar la base), CSRF global intacto, sin `authMiddleware`, cliente service role
solo en `src/server/surveys/public.ts`.

### 4.2 Hooks y tipos

`src/lib/surveys/` : `types.ts`, `schemas.ts`, `queries.ts` (claves de React Query
`["surveys", orgId, ...]`), `hooks.ts`, `catalog.ts`, `dimensions.ts`, `analysis.ts` (+ tests),
`csv.ts` (si hace falta).

### 4.3 Forma de `survey_results` y análisis

```jsonc
{
  "status": "ok", // | "insufficient" | "not_closed"
  "minGroup": 5,
  "n": 37,
  "cut": "department", // | "none" | "location" | "tenure"
  "hiddenGroups": 1,
  "questions": [
    {
      "id": "q-eng-1", "type": "scale", "dimension": "engagement", "tone": "positive",
      "total": { "n": 37, "dist": { "1": 2, "2": 3, "3": 8, "4": 14, "5": 10 } },
      "groups": [ { "key": "<department uuid>", "n": 12, "dist": { ... } },
                  { "key": null, "suppressed": true } ]
    },
    { "id": "q-txt-1", "type": "text", "suppressed": false, "comments": ["...", "..."] },
    { "id": "q-x", "suppressed": true }
  ]
}
```

`nps`: `dist` con claves "0".."10"; `yes_no`: `{"true": n, "false": n}`. Los nombres de los
grupos los pone el servidor de la app (no la RPC) leyendo `departments`/`locations` con el
token del usuario.

`src/lib/surveys/analysis.ts` (puro): `analyzeAggregated(current: AggregatedResults, previous?:
AggregatedResults, t: Translate): SurveyAnalysis` reutiliza la lógica de `analyzeSurvey`
(favorabilidad 4–5 / 3 / 1–2 con `tone` invertido, eNPS = %9–10 − %0–6, insights por reglas,
plan de acción, comparación) sobre distribuciones. Los tests de `survey-results.test.ts` se
portan: se agregan las respuestas generadas a distribuciones y el resultado tiene que coincidir.
`survey-results.ts` se borra en T4 cuando ya nadie lo importa (el generador pasa a `scripts/` en
T6).

### 4.4 Ciclo de vida

Campaña continua (sin `closes_at`, `reminder_offsets_days = '{}'`). Resultados **por trimestre
calendario cerrado** (`p_period = 'YYYY-Qn'`, por `submitted_on`), cada uno con su propio
mínimo de 5; nunca acumulado en curso (sería el mismo ataque de diferencias que mirar una
campaña abierta). `listSurveyCampaignsFn` devuelve los períodos disponibles. Participación:
solo total de la campaña. Analytics (T5) usa la participación de la campaña continua de
onboarding en lugar del "85 %" inventado.

## 5. Plantillas e ids estables

### 5.1 Dimensiones (clave → etiqueta en `surveys.dimension.<clave>`)

`engagement` (Compromiso), `leadership` (Liderazgo), `recognition` (Reconocimiento),
`communication` (Comunicación), `development` (Desarrollo), `wellbeing` (Bienestar),
`workload` (Carga de trabajo), `role_clarity` (Claridad de rol), `collaboration` (Colaboración),
`compensation` (Compensación), `work_conditions` (Condiciones de trabajo), `culture` (Cultura),
`equity` (Equidad), `balance` (Equilibrio), `flexibility` (Flexibilidad), `inclusion`
(Inclusión), `integration` (Integración), `belonging` (Pertenencia), `resources` (Recursos),
`goals` (Objetivos), `satisfaction` (Satisfacción), `overall` (Experiencia general), `enps`
(eNPS), `preboarding` (Preboarding), `application` (Aplicación), `content` (Contenido),
`facilitator` (Facilitador), `materials` (Materiales), `relevance` (Relevancia), `impact`
(Impacto), `results` (Resultados), `pace` (Ritmo), `organization` (Organización),
`schedule` (Fecha y horario), `catering` (Catering). Es la lista cerrada que valida
`survey_questions_valid`; una dimensión nueva = migración nueva.

Categorías: `pulse`, `climate` (hoy `clima`), `training` (`capacitacion`), `events`
(`eventos`), `lifecycle` (nueva). Tipos: `escala`→`scale`, `nps`, `texto`→`text`,
`si-no`→`yes_no`; tono `valora`→`positive`, `mejora`→`negative`.

### 5.2 Catálogo

`src/lib/surveys/catalog.ts` (T2) con las 16 plantillas de hoy, `huma_key` = id actual
(`pulse-semanal`, `clima-anual`, …) e ids de pregunta **escritos a mano** y estables
(`<huma_key>-<slug>`, por ejemplo `clima-anual-lider-feedback`), más dos nuevas:
`lifecycle-onboarding` (primer mes: 6 preguntas escala + 1 NPS + 1 texto) y `lifecycle-exit`
(salida: 6 escala + 1 NPS + 1 texto). Textos en es y en por i18n (`surveys.catalog.*`, claves
nuevas); al copiar a la empresa se guarda el texto en el idioma `default_locale`. Un test
verifica que todos los ids sean únicos y pasen el regex y que el catálogo pase el mismo
validador que la base (`src/lib/surveys/schemas.ts` replica `survey_questions_valid`).

## 6. Página pública `/s/$token` (T3)

`src/routes/s.$token.tsx` (+ `src/routeTree.gen.ts`). Sin sesión, `noindex`, sin referrer
(`<meta name="referrer" content="no-referrer">`), cabeceras como `preboarding.$token.tsx`.
Todas las preguntas en una página agrupadas por dimensión; escala con radios accesibles
(`fieldset`/`legend`), NPS 0–10, sí/no, textarea (2000). Un solo botón "Enviar". Estados:
`open`, `responded`, `closed`, `not_open` (con fecha de apertura), `invalid` (mismo texto para
inválido/vencido/revocado/cancelado), `rate_limited`. Arriba: nombre y logo de la empresa
(URL pública de branding de B9) y el aviso de anonimato (borrador legal). Nada de datos de la
persona. Las respuestas en curso solo en memoria (no `localStorage`). Namespace i18n nuevo
**`surveyPublic`**.

## 7. Datos de demo (T6)

`scripts/survey-demo.ts` (el generador pseudoaleatorio de `survey-results.ts`, adaptado a ids
estables) y la extensión de `scripts/seed-demo.ts`: en la empresa de demo crea copias de 4
plantillas, 4 campañas cerradas (dos ediciones de `clima-anual` para la comparación, un pulse y
una capacitación) e inserta respuestas sintéticas **directo con la service role en una
función de seed** (`private.survey_seed_responses(p_org, p_campaign, p_rows jsonb)`, solo
service role, que rechaza si la empresa no tiene `is_demo`/el nombre de demo usado hoy por
`seed-guard.ts`; T6 verifica cuál es la marca real y lo dice). Cada área con 5 o más
respuestas salvo una (para que se vea la supresión). Sin invitaciones ni mails.

## 8. Archivos exclusivos por tarea

| Tarea | Archivos                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| T0    | `docs/B5-DESIGN.md`, sección B5 de `docs/plan/PENDIENTES-USUARIO.md`.                                                                                                                                                                                                                                                                                                                                                                                        |
| T1    | `supabase/migrations/20261218000000_surveys_enums.sql`, `20261218000100_surveys.sql`, `supabase/tests/database/30_…` a `33_…`.                                                                                                                                                                                                                                                                                                                               |
| T2    | `src/server/surveys/**`, `src/lib/surveys.functions.ts`, `src/lib/survey-public.functions.ts`, `src/lib/surveys/**`, `src/server/email/worker.ts` (solo `linkUrlFor`), `src/server/email/render.ts` y `src/locales/{es,en}/email.ts` (solo plantillas de encuesta, claves nuevas), `src/server/cron/jobs.ts` (una entrada), `scripts/org-lifecycle.ts` (export/exclusión de §1), `src/locales/{es,en}/surveys.ts` (claves nuevas de dimensiones y catálogo). |
| T3    | `src/routes/s.$token.tsx`, `src/routeTree.gen.ts`, `src/components/survey-public/**`, `src/locales/{es,en}/surveyPublic.ts` (nuevo) y su registro en el índice de locales.                                                                                                                                                                                                                                                                                   |
| T4    | `src/routes/dashboard.surveys.tsx`, `src/components/survey-dialogs.tsx`, `src/components/survey-report.tsx`, `src/lib/survey-model.ts`, `src/lib/survey-results.ts` (+ test, borrar), `src/lib/legacy-storage.ts` (claves `huma-survey-templates-v2`, `huma-surveys-launched`, `huma-surveys-finished`), `src/locales/{es,en}/surveyReport.ts` (claves nuevas).                                                                                              |
| T5    | `src/routes/dashboard.analytics.tsx`, `src/lib/analytics-model.ts` (+ tests), `src/components/analytics/**` si existe, `src/locales/{es,en}/analytics.ts` (claves nuevas), `src/lib/legacy-storage.ts` **solo después de T4** (clave `huma-analytics-goals`).                                                                                                                                                                                                |
| T6    | `scripts/survey-demo.ts`, `scripts/seed-demo.ts`, la función `private.survey_seed_responses` va en la migración de T1 (T6 solo la usa).                                                                                                                                                                                                                                                                                                                      |
| T7    | `src/locales/{es,en}/{landing,pricing,surveyReport,humi,notifications,offboarding,legal}.ts` (claves nuevas) y los componentes que pasan a usarlas.                                                                                                                                                                                                                                                                                                          |

Si T3 y T4 corren en paralelo, solo T3 agrega rutas.

## 9. Variables de entorno

Ninguna nueva. Usa `LINK_SIGNING_SECRET`, `APP_URL`, `APP_ENV` y la configuración de mail de B4.
Sin `LINK_SIGNING_SECRET` válido, `launchSurveyFn` responde `link_secret_missing` y no crea nada.

## 10. Textos legales a cambiar (para el usuario y su abogado, no para un agente)

T7 agrega las claves nuevas con un texto **BORRADOR** y un comentario `// DRAFT_LEGAL: pendiente
de revisión legal (B5)` en cada una; no se borra ni edita ninguna clave existente.

1. `legal.privacy` sección "Qué datos tratamos" (`surveysText`): reemplazar "agrupadas" por la
   descripción real: respuesta sin identidad, solo fecha (día), área, sede y banda de
   antigüedad; comentarios sin atributos.
2. Nueva sección "Encuestas y anonimato": qué ve la empresa (agregados ≥ 5, un corte por vez,
   resultados al cerrar), qué no (quién respondió qué), y el **límite** de la decisión 1
   (sin garantía frente a análisis forense de la base; la empresa sí sabe a quién invitó y a
   quién le mandó recordatorios).
3. Base legal y responsable: la empresa cliente es responsable del tratamiento; HUMA es
   encargado. Ley 25.326 (Argentina) y, si hay clientes en otros países, su equivalente.
4. Retención: respuestas mientras la empresa sea cliente (se borran con el borrado de la
   empresa de B10); invitaciones se pueden purgar a los N días de cerrada la campaña
   (decisión pendiente; por defecto se conservan para no reinvitar).
5. `security.access.surveys` y el aviso de la página pública y del mail de invitación (mismo
   texto corto en los tres lugares).
6. Términos: prohibición para la empresa cliente de intentar re-identificar respuestas.

Texto borrador propuesto para el aviso corto (es):
"BORRADOR — pendiente de revisión legal. Tus respuestas son anónimas: no guardamos quién
respondió qué. <Empresa> solo ve resultados de grupos de 5 personas o más y los comentarios sin
datos de quién los escribió."
