# B3 design: files, documents and real preboarding

Status: **binding contract** for every B3 agent. If an implementation detail is not covered
here, follow the B2 patterns (`docs/B2-DESIGN.md`, `supabase/migrations/20261205000000_people.sql`,
`src/server/people/*`, `src/lib/people.functions.ts`, `src/lib/people/*`). If something here is
impossible (in particular anything in section 0.1 "verify first"), stop and report it; do not
improvise a different contract.

Goal of B3: employee files and folders (today `src/lib/record-store.ts` + `src/lib/file-store.ts`,
localStorage + IndexedDB), documents sent for signature (today `huma-documents` in
`dashboard.documents.tsx`) and preboarding uploads move to Postgres + a **private** Supabase
Storage bucket, isolated per organization. The public `/preboarding/$token` page becomes a real
flow the new hire completes from their own device: consent, personal data, uploads, one-time
submission, rate limited, with an in-app notification for HR. E-signature stays **manual** (HR
marks a document as signed). Reminders stay as they are (Gmail compose link; no SMTP until B4).
Templates, surveys and calendar custom events stay client-side (B5).

Language rules: tables, columns, enums, functions, identifiers and comments in English. UI strings
only through `src/locales/{es,en}/<ns>.ts`, append-only keys, es/en parity (`catalogs.test.ts`).
What Spanish users see does not change except where behaviour changes (new keys, never edited
old ones).

---

## 0. Phases

| Phase         | Who                                         | What                                                                                                                                                                                  |
| ------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0 Foundation | one agent                                   | Section 0.1 verification, then sections 1–6, 8 and 9: migration, storage policies, pgTAP, server modules, server functions, client data layer, validators, seed, CI, AUTH/DATA notes. |
| P1 Modules    | three parallel agents, one per group in 7.2 | Swap each module to the B3 data layer. Only touch the files of your group.                                                                                                            |
| P2 Cleanup    | one agent                                   | Delete `record-store.ts`, strip `file-store.ts` to `downloadBlob`, call `clearLegacyFileStorage()`, remove the B2 `resolvePreboardingTokenFn`, final docs (7.4).                      |

P1 agents must not edit frozen files (7.1). If a frozen file needs a change, report it instead.

### 0.1 Verify first (P0, before writing the migration)

What was verified while writing this design (local stack, Supabase CLI images
`postgres:17.12.0.006`, storage schema at 82 storage migrations):

- The `storage` schema (`storage.buckets` with `file_size_limit` / `allowed_mime_types`,
  `storage.objects`, `storage.foldername()`) exists even when `storage-api` is excluded from
  `supabase start`: the CLI runs the storage migrations as a one-off before the user migrations
  (observed: storage migrations at 01:53:20, `20261204000000_baseline` at 01:53:22, no storage
  container ever created).
- As `postgres` (the migration role, `rolbypassrls = true`) a migration can
  `insert into storage.buckets (...)` and `create policy ... on storage.objects`; `postgres` has
  `select, insert` on `storage.objects`. RLS is enabled (not forced) on `storage.objects`.
- `storage.objects` has trigger `protect_objects_delete`: SQL `delete` raises `42501` unless
  `set local storage.allow_delete_query = 'true'`. **An RPC cannot delete objects**: deletions go
  through the Storage API (section 3.6).
- `anon` and `authenticated` have table privileges on `storage.objects` (Supabase defaults); only
  policies protect it. No policy may target `anon` or `public`.
- `@supabase/storage-js` `createSignedUrl(path, ttl, { download })` appends `download=` **outside**
  the signed token: whoever holds the URL can strip it and get the file inline. Attachment
  disposition is therefore a convenience, not a control. The real controls are: a separate origin
  (the Supabase project domain, never the app origin), short TTL (60 s), the `contentType` set by
  the server from the magic-byte result, and an allowlist with no HTML/SVG/XML/script types.
- TanStack Start 1.168 server functions accept `FormData` for POST. The handler calls
  `request.formData()` **before** function middleware runs (`server-functions-handler.js`), so
  body size cannot be limited in `authMiddleware`; it must be limited in a request middleware
  (`src/start.ts`, 3.5). The existing `validate(zodSchema)` helper does not fit FormData; use the
  `formDataValidator` in 3.2.

Not verified (no storage container was running on the shared stack). **P0 verifies these first**
on a private stack (below) and stops and reports if any fails:

1. Upload with the **user-token client** (`createUserClient(accessToken).storage.from(...).upload`,
   `upsert: false`) succeeds when the INSERT policy (2.2) passes and fails with 403 otherwise,
   and needs no UPDATE policy. Test it with an owner **and with a member that has only
   `payroll:edit`** (passes INSERT, has no SELECT on employee paths). If the Storage API needs
   SELECT on insert and the payroll-only upload fails, the fallback is fixed: for uploads by a
   caller without records:view the server uploads with the **admin client** after `requireModule`
   (the RPC check still runs); record the finding in this section.
   **Superseded (security review):** every app upload now uses the admin client and there is no
   storage policy for users (section 2). The user-token upload did work (also payroll-only).
   1b. Inspect the `storage.objects` row created by check 1 and confirm the metadata keys the RPCs
   compare (assumed `metadata->>'size'` and `metadata->>'mimetype'`). If the keys differ, use the
   real ones in the RPCs and in the pgTAP fixtures (pgTAP hand-writes these rows, so it cannot
   catch a wrong key).
2. `createSignedUrl` with the **admin client** returns a URL on `SUPABASE_URL` that serves the
   object with `Content-Disposition: attachment; filename=...` and the stored `Content-Type`.
3. Storage enforces the bucket `file_size_limit` and `allowed_mime_types` (upload of a
   `text/html` content type is rejected).
4. `supabase db reset` followed by `supabase test db` works with the **exact CI exclusion list**
   (`-x studio,imgproxy,realtime,storage-api,edge-runtime,logflare,vector,supavisor,mailpit,postgres-meta,kong,postgrest`).
   If the storage schema is missing after `db reset` with that list, apply the CI fallback in
   section 8.
5. A request middleware in `src/start.ts` runs before the server-function handler calls
   `request.formData()` (send an oversized multipart request and confirm the 413 arrives without
   the body being parsed). If not, record it; the platform's 100 MB request limit is then the only
   pre-parse bound and 3.5 is dropped.

Private stack (does not disturb other agents on the shared 443xx stack): copy `supabase/` to a
scratch folder, set a different `project_id` and ports 445xx in the copy's `config.jsonc`, then
`bunx supabase start --workdir <copy>` (storage-api included; studio, imgproxy, realtime,
edge-runtime, logflare, vector, supavisor, mailpit may be excluded), run the checks, and
`bunx supabase stop --workdir <copy>` when done. Never `supabase stop` the shared stack. For P1
dev testing, storage-api must be running on whatever stack the dev server points to: if the
shared stack was started without it, use the same private-stack recipe.

---

## 1. SQL schema

One migration: `supabase/migrations/20261206000000_files_preboarding.sql`. Conventions copied from
B1/B2: `set search_path = ''` on every function, fully qualified names, `private` schema for
helpers and counters, RLS **enabled and forced** on every new `public` table, explicit grants,
`organization_id` immutable via the existing `private.forbid_org_change()` trigger,
`private.set_updated_at` on updatable tables, composite FKs `(organization_id, <id>)`.

### 1.1 Write model and error convention

Same as B2 1.1: `authenticated` gets SELECT only (through policies); every write is a
`public.*` `security definer` RPC that, in one transaction, checks `p_org`, checks the module
permission with `private.require_access`, validates, mutates, and calls
`private.write_audit(..., p_ip)`. Preboarding RPCs (1.7) are the exception: executable by
`service_role` only, authorised by the token hash instead of `auth.uid()`.

Errors (extends B2 table 1.1; codes in section 3.3):

| Situation                                   | SQL                                                                                                         | Server code                       |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------- |
| no permission                               | `42501`                                                                                                     | `forbidden` 403                   |
| row missing / other org                     | `P0002 not_found`                                                                                           | `not_found` 404                   |
| storage object missing or size/mime differs | `raise exception 'object_mismatch' using errcode = 'P0001'`                                                 | `failed` 500 (server bug; logged) |
| download of an infected file                | `raise exception 'file_blocked' using errcode = 'P0001'`                                                    | `file_blocked` 409                |
| duplicate custom folder                     | `23505` on `employee_folders_employee_name_key`                                                             | `duplicate_folder` 409            |
| invalid document transition                 | `raise exception 'invalid_transition' using errcode = 'P0001'`                                              | `invalid_transition` 409          |
| bad input                                   | `22xxx` / `23514` / `23503`                                                                                 | `invalid` 400                     |
| preboarding outcomes                        | **returned** as `jsonb {"status": ...}`, never raised (1.7: a raise would roll back the rate-limit counter) | per status, table 3.3             |

### 1.2 Enums

```sql
create type public.file_scan_status as enum ('not_scanned', 'pending', 'clean', 'infected', 'skipped');
create type public.file_area as enum ('employees', 'documents');
create type public.employee_file_source as enum ('record', 'signature', 'preboarding');
create type public.document_recipient_status as enum ('pending', 'signed', 'cancelled');
create type public.org_notification_kind as enum ('preboarding_submitted');
```

`file_scan_status` decision: one enum with all five values. Until a scanner exists every file is
`not_scanned`. `pending` = queued for an asynchronous scanner, `skipped` = a scanner exists but
did not scan this file (type/size excluded), `clean` / `infected` = scanner verdicts. The task's
"pending/clean/infected/skipped + not_scanned" is satisfied by this single enum.

`document_recipient_status` decision: `expired` is **derived**, not stored (no cron until B4):
displayed status = `expired` when `status = 'pending' and due_date < org today` (SQL view column
and TS `deriveDocumentStatus(row, today)`, parity-tested). "sent" is not a status: every
recipient row is created as `pending` with `sent_at`.

Category decision: categories are stored as **English slugs**, the keys of today's
`DOC_CATEGORY_FOLDER` values: `personal, employment, compensation, payslips, leave, training,
evaluations, benefits, offboarding, other`. Check constraint
`category in (...)`. Spanish names are display only (`doc-categories.ts`, 4.5). Note:
`DEFAULT_FOLDERS` in `dashboard.records.tsx` uses id `desempeno`; the records group renames it to
`evaluations`.

### 1.3 Bucket

```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('org-files', 'org-files', false, 10485760, array[
  'application/pdf', 'image/png', 'image/jpeg', 'image/webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
```

One private bucket for all organizations; the first path segment is the organization id.
`supabase/config.jsonc` buckets stay commented (the migration is the single source of truth, so
staging gets the bucket on `db push`).

Object paths (object name = generated uuid, no extension, original name only in Postgres):

| Area        | Path                                                  | Written by                                   |
| ----------- | ----------------------------------------------------- | -------------------------------------------- |
| `employees` | `{organization_id}/employees/{employee_id}/{file_id}` | Records upload, wizard step 4, preboarding   |
| `documents` | `{organization_id}/documents/{file_id}`               | Documents "new document" (one file per send) |

Signed documents decision: **reference, not copy**. Marking a recipient as signed files an
`employee_files` row that points to the document's `stored_files` row (same object, as today's
`fileId` reuse). Downloads are always signed by the server after an RPC authorisation keyed by
the row the user clicked (3.4), so the object path does not have to match the module of the row.

### 1.4 Tables

**stored_files** (one row per storage object; metadata only)

```sql
id uuid primary key,                              -- = last path segment; generated by the server
organization_id uuid not null references public.organizations (id) on delete cascade,
area public.file_area not null,
employee_id uuid,                                 -- required when area = 'employees'
object_path text not null unique,                 -- checked: matches the area layout above with these ids
original_name text not null check (length(original_name) between 1 and 150),  -- sanitized (3.1)
mime_type text not null check (mime_type in (<the six bucket types>)),
size_bytes integer not null check (size_bytes between 1 and 10485760),
sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
scan_status public.file_scan_status not null default 'not_scanned',
scanned_at timestamptz, scan_engine text check (length(scan_engine) <= 60),
uploaded_by uuid references auth.users (id) on delete set null,   -- null = preboarding/seed
uploaded_via text not null check (uploaded_via in ('app', 'preboarding')),
created_at timestamptz not null default now(),
unique (organization_id, id),
foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
check ((area = 'employees') = (employee_id is not null))
```

Rows are never updated by users; only `scan_status`/`scanned_at`/`scan_engine` change (service
role, future scanner). No delete RPC in B3 (section 10, deferred).

**employee_folders** (custom folders; replaces `huma-legajo-folders`)

```sql
id uuid pk default gen_random_uuid(), organization_id, employee_id uuid not null,
composite fk to employees on delete cascade,
name text not null check (length(trim(name)) between 1 and 60),
created_by uuid references auth.users (id) on delete set null, created_at,
unique (organization_id, id)
-- unique index employee_folders_employee_name_key on (employee_id, lower(name))
```

The ten default folders are code constants (not rows). A custom folder name equal (case
insensitive) to a default folder's Spanish or English label is rejected client-side (as today)
and is harmless server-side.

**employee_files** (record documents; replaces `huma-legajo-docs` + `huma-preboarding-uploads`)

```sql
id uuid pk default gen_random_uuid(), organization_id, employee_id uuid not null,
composite fk to employees on delete cascade,
file_id uuid,                                     -- null = metadata-only entry (seed samples, signed doc sent without file)
foreign key (organization_id, file_id) references public.stored_files (organization_id, id),
name text not null check (length(trim(name)) between 1 and 200),   -- display name
category text check (category in (<10 slugs>)),
folder_id uuid, foreign key (organization_id, folder_id) references public.employee_folders (organization_id, id) on delete restrict,
source public.employee_file_source not null,
document_recipient_id uuid unique,                -- set when source = 'signature'
foreign key (organization_id, document_recipient_id) references public.document_recipients (organization_id, id) on delete cascade,
created_by uuid references auth.users (id) on delete set null, created_at,
check ((category is null) <> (folder_id is null)),
check ((source = 'signature') = (document_recipient_id is not null))
```

Exactly one of `category` / `folder_id`: default folder by slug or a custom folder. Folders
cannot be deleted while they hold files (`on delete restrict`; folder deletion is not in B3).
Index `(organization_id, employee_id, created_at)`.

**documents** (one row per send; replaces `huma-documents` with recipients split out)

```sql
id uuid pk default gen_random_uuid(), organization_id,
name text not null check (length(trim(name)) between 1 and 200),
category text not null check (category in (<10 slugs>)),
message text check (length(message) <= 2000),
due_date date,
file_id uuid, foreign key (organization_id, file_id) references public.stored_files (organization_id, id),
external_ref text check (length(external_ref) <= 64),      -- seed key, e.g. 'D-1001'
created_by uuid references auth.users (id) on delete set null, created_at,
unique (organization_id, id), constraint documents_org_external_ref_key unique (organization_id, external_ref)
```

**document_recipients**

```sql
id uuid pk default gen_random_uuid(), organization_id, document_id uuid not null,
foreign key (organization_id, document_id) references public.documents (organization_id, id) on delete cascade,
employee_id uuid not null, composite fk to employees on delete cascade,
status public.document_recipient_status not null default 'pending',
sent_on date not null,                            -- org today at creation
signed_on date, cancelled_at timestamptz, reminded_at timestamptz,
created_at, updated_at,
unique (document_id, employee_id), unique (organization_id, id),
check ((status = 'signed') = (signed_on is not null)),
check ((status = 'cancelled') = (cancelled_at is not null))
```

**preboarding_links** (B2 table, new columns)

```sql
alter table public.preboarding_links
  add column collect_sensitive boolean not null default false,
  add column completed_at timestamptz,
  add column upload_count smallint not null default 0 check (upload_count between 0 and 10),
  add column upload_bytes bigint not null default 0 check (upload_bytes between 0 and 52428800);
```

Per-link limits: 10 files, 50 MiB total, one final submission (`completed_at`).

**preboarding_submissions** (consent proof + submission record; no personal values)

```sql
id uuid pk default gen_random_uuid(), organization_id, employee_id uuid not null, composite fk on delete cascade,
link_id uuid not null unique references public.preboarding_links (id) on delete cascade,
consent_version text not null check (consent_version ~ '^[0-9]{4}-[0-9]{2}-v[0-9]+$'),
consent_locale text not null check (consent_locale in ('es', 'en')),
consent_text_sha256 text not null check (consent_text_sha256 ~ '^[0-9a-f]{64}$'),
consent_org_name text not null check (length(consent_org_name) <= 200),
consented_at timestamptz not null default now(),
consent_ip inet, consent_user_agent text check (length(consent_user_agent) <= 300),
submitted_at timestamptz, submit_ip inet,
fields_submitted text[] not null default '{}',    -- field names only, never values
files_submitted smallint not null default 0,
created_at
```

Retention: kept with the employee (cascade). Consent is proof under Ley 25.326 and must outlive
the link.

**org_notifications** + **org_notification_states** (per-user read state in the DB)

```sql
-- org_notifications
id uuid pk default gen_random_uuid(), organization_id,
kind public.org_notification_kind not null,
module public.app_module not null,               -- who may see it: can_access(org, module, 'view')
employee_id uuid, composite fk to employees on delete cascade,
params jsonb not null default '{}' check (jsonb_typeof(params) = 'object' and pg_column_size(params) <= 2048),
created_at timestamptz not null default now()
-- index (organization_id, created_at desc)

-- org_notification_states
notification_id uuid not null references public.org_notifications (id) on delete cascade,
user_id uuid not null references auth.users (id) on delete cascade,
read_at timestamptz, dismissed_at timestamptz,
primary key (notification_id, user_id)
```

`params` holds data, not rendered text: for `preboarding_submitted`
`{"employeeName": text, "files": int, "fields": int}`. The client renders it with i18n keys.
Notification decision: persisted in the DB, readable by members with `onboarding:view` (the
module that issues links), shown in the existing popover next to the client-side ones (4.4).

**private.rate_limits** (fixed-window counters; private schema, no grants to API roles)

```sql
bucket text not null check (length(bucket) <= 200),
window_start timestamptz not null,
hits integer not null default 0,
primary key (bucket, window_start)
```

`private.rate_limit_hit(p_bucket text, p_max int, p_window_seconds int) returns boolean`
(volatile, definer): computes `window_start = to_timestamp(floor(extract(epoch from now()) / w) * w)`,
`insert ... on conflict do update set hits = hits + 1 returning hits`, returns `hits <= p_max`.
`private.rate_limit_peek(p_bucket text, p_max int, p_window_seconds int) returns boolean` reads
the current window without incrementing (true = under the limit); used for buckets that are
checked on every call but incremented only on some outcomes (5.3).
With probability 1/100 it also deletes rows older than one day (no pg_cron needed). Buckets
store **hashed** IPs: `'pb:<action>:ip:' || encode(extensions.digest(host(ip), 'sha256'), 'hex')`
and `'pb:<action>:tok:' || token_hash`. A null IP uses `'pb:<action>:ip:unknown'`.

### 1.5 Views

All `with (security_invoker = true)`, `grant select to authenticated, service_role`.

- `public.employee_file_rows`: `employee_files` left join `stored_files` left join
  `employee_folders` → `id, organization_id, employee_id, name, category, folder_id, folder_name,
source, document_recipient_id, created_at, file_id, original_name, mime_type, size_bytes,
scan_status`. (When RLS hides the `stored_files` row, the file columns are null: the client
  then treats it as metadata-only, which cannot happen with the policies below but fails safe.)
- `public.document_rows`: `document_recipients` join `documents` join `employees` left join
  `stored_files` → `id (recipient id), organization_id, document_id, name, category, message,
due_date, file_id, original_name, employee_id, recipient_name (full_name), recipient_email
(work_email), status, display_status ('expired' rule 1.2 using private.org_today), sent_on,
signed_on, reminded_at, created_at`.

### 1.6 Permissions per table

| Table / view                                         | SELECT policy (`to authenticated`)                                                                                                                                                               | Writes (RPC check)                                                                                                                |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| stored_files                                         | `(area = 'employees' and can_access(org,'records','view')) or (area = 'documents' and (can_access(org,'documents','view') or can_access(org,'records','view')))` (signed docs appear in records) | RPCs only                                                                                                                         |
| employee_folders, employee_files, employee_file_rows | `can_access(org,'records','view')`                                                                                                                                                               | `create_employee_folder`: records:edit; `create_employee_file`: records:edit **or payroll:edit** (wizard hires with payroll:edit) |
| documents, document_recipients, document_rows        | `can_access(org,'documents','view')`                                                                                                                                                             | documents:edit                                                                                                                    |
| preboarding_submissions                              | `can_access(org,'onboarding','view') or can_access(org,'records','view')`                                                                                                                        | service_role RPCs only                                                                                                            |
| org_notifications                                    | `can_access(org, module, min_access)` (`min_access` defaults to `'view'`; B20 `check_in` notices use `'edit'`)                                                                                   | service_role RPCs only (inserted by `preboarding_submit`)                                                                         |
| org_notification_states                              | `user_id = (select auth.uid())`                                                                                                                                                                  | `mark_org_notifications` (own rows only)                                                                                          |
| private.rate_limits                                  | none (private schema)                                                                                                                                                                            | `private.rate_limit_hit` only                                                                                                     |

`service_role`: `select` on all new tables and views; `insert/update` only where the seed or the
scanner needs it (`stored_files` update of scan columns, `employee_files`/`documents`/
`document_recipients` insert for the seed). `anon`: nothing, on any new table, view or function.

A payroll-only editor may upload files in the wizard but cannot see them afterwards (no
records:view). That is intended, like sensitive fields in B2.

### 1.7 RPCs

All `public`, `security definer`, `set search_path = ''`, `revoke all ... from public, anon`.
Authenticated RPCs: `grant execute ... to authenticated`, `p_org uuid` first, `p_ip inet default null`
last. Preboarding RPCs: `grant execute ... to service_role` **only** (also revoked from
`authenticated`).

Authenticated:

| Function                                                                                                                                   | Permission                                                                               | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `create_employee_file(p_org, p_employee uuid, p_file jsonb, p_name text, p_category text, p_folder uuid, p_ip) returns uuid`               | records:edit or payroll:edit                                                             | `p_file` = `{id, originalName, mimeType, sizeBytes, sha256, scanStatus}` or null (metadata-only). Locks the employee (`private.lock_employee`). When `p_file` is given: path = `{org}/employees/{employee}/{id}`; requires a `storage.objects` row with `bucket_id = 'org-files'`, that name, `(metadata->>'size')::bigint = sizeBytes` and `metadata->>'mimetype' = mimeType`, else `object_mismatch`; inserts `stored_files` (`uploaded_via = 'app'`) then `employee_files` (`source = 'record'`). `p_folder` must belong to the same employee. Audit `employee_file.uploaded` (metadata: file id, mime, size; never the name of the person) |
| `create_employee_folder(p_org, p_employee, p_name text, p_ip) returns uuid`                                                                | records:edit                                                                             | audit `employee_folder.created`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `create_document(p_org, p_document jsonb, p_recipients uuid[], p_file jsonb, p_ip) returns uuid`                                           | documents:edit                                                                           | `p_document` = `{name, category, message?, dueDate?}`; 1..200 recipients, all employees of `p_org` (else `not_found`), duplicates removed; `p_file` like above with path `{org}/documents/{id}` and `mime_type = 'application/pdf'` only; recipients `pending`, `sent_on = private.org_today(p_org)`. Audit `document.created` (`{recipients: n, hasFile}`)                                                                                                                                                                                                                                                                                    |
| `remind_document(p_org, p_recipient uuid, p_ip) returns timestamptz`                                                                       | documents:edit                                                                           | only from `pending` (else `invalid_transition`); sets `reminded_at = now()`; audit `document.reminded`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `cancel_document(p_org, p_recipient, p_ip)`                                                                                                | documents:edit                                                                           | `pending` → `cancelled`; audit `document.cancelled`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `mark_document_signed(p_org, p_recipient, p_ip) returns date`                                                                              | documents:edit                                                                           | `pending` (including derived expired) → `signed`, `signed_on = org today`; inserts `employee_files` (`source = 'signature'`, `name` = document name without a trailing `.pdf`, `category` = document category, `file_id` = document file, `document_recipient_id`) in the same transaction; audit `document.signed`                                                                                                                                                                                                                                                                                                                            |
| `authorize_file_download(p_org, p_kind text, p_id uuid, p_ip) returns table (object_path text, download_name text, mime_type text)`        | per kind                                                                                 | `p_kind = 'employee_file'` → row of `employee_files` in `p_org`, records:view; `'document_recipient'` → row of `document_recipients`, documents:view. No file → `not_found`; `scan_status = 'infected'` → `file_blocked`. Writes audit `file.downloaded` (`{kind, id, fileId}`) atomically with the authorisation                                                                                                                                                                                                                                                                                                                              |
| `mark_org_notifications(p_org, p_ids uuid[], p_action text)`                                                                               | member + row visibility                                                                  | `p_action in ('read','dismiss')`; `p_ids` null = every notification of `p_org` visible to the caller; upserts own `org_notification_states`. No audit (high frequency)                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `issue_preboarding_link(p_org, p_employee, p_token_hash, p_expires_at, p_ip inet default null, p_collect_sensitive boolean default false)` | onboarding:edit or payroll:edit; `p_collect_sensitive = true` also requires records:edit | **Replaces** the B2 5-argument function (drop it first, so there is no overload). New parameter last so B2 positional calls keep working; update the signature string in `07_people_rls.test.sql`. Audit metadata adds `collectSensitive`                                                                                                                                                                                                                                                                                                                                                                                                      |

Preboarding (`service_role` only). Every function takes `p_token_hash text` (64 hex) and
`p_ip inet`, starts by applying the rate limits of its row in 5.3 (a limited call returns
`{"status":"rate_limited"}` and changes nothing else), then loads the link `for update` and
requires `revoked_at is null and expires_at > now() and completed_at is null` (else
`{"status":"invalid"}`, or `{"status":"completed"}` when only `completed_at` is set). Mutations
run inside a nested `begin ... exception when others then ... end` block so a validation error
returns a status instead of rolling back the counters. Every function returns `jsonb`.

| Function                                                                                                            | Returns (`status` = `ok` unless noted)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `preboarding_resolve(p_token_hash, p_ip)`                                                                           | `{status, firstName, orgName, collectSensitive, consented: bool, uploadsRemaining, bytesRemaining}`. Never returns stored personal data, employee id or org id                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `preboarding_consent(p_token_hash, p_consent_version, p_consent_locale, p_consent_text_sha256, p_user_agent, p_ip)` | inserts the `preboarding_submissions` row (or, if it exists, updates the consent columns when the version differs); `consent_org_name` = current org name. Audit `preboarding.consented` (actor null)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `preboarding_reserve_upload(p_token_hash, p_size_bytes int, p_ip)`                                                  | requires consent (`{"status":"consent_required"}`); when `upload_count + 1 > 10` or `upload_bytes + size > 50 MiB` → `{"status":"quota_exceeded"}`; else increments both counters and returns `{status, organizationId, employeeId}` for the object path. Counters are never decremented (a failed upload consumes quota; conservative)                                                                                                                                                                                                                                                                                                                                                                                                 |
| `preboarding_commit_upload(p_token_hash, p_file jsonb, p_name text, p_category text, p_ip)`                         | same object check as `create_employee_file` (path `{org}/employees/{employee}/{id}`); inserts `stored_files` (`uploaded_via = 'preboarding'`, `uploaded_by` null) and `employee_files` (`source = 'preboarding'`, category slug, default `personal`); `files_submitted + 1`. Audit `preboarding.file_uploaded` (actor null). Returns `{status, fileId}`                                                                                                                                                                                                                                                                                                                                                                                 |
| `preboarding_submit(p_token_hash, p_personal jsonb, p_sensitive jsonb, p_ip)`                                       | requires consent. `p_sensitive` must be null/`{}` unless `collect_sensitive`, else `{"status":"invalid"}`. Applies the patches through `private.apply_personal_patch` / `private.apply_sensitive_patch` with the allowlists of 5.4, lifecycle events `profile_updated` / `sensitive_updated` (`actor_user_id` null, `changes = {"source":"preboarding","fields":[...]}`); duplicate document → `{"status":"duplicate_document"}` (whole submit rolled back, counters kept); sets `submitted_at`, `submit_ip`, `fields_submitted`, `completed_at` on the link, revokes the employee's other active links, inserts one `org_notifications` row (`module = 'onboarding'`), audit `preboarding.submitted` (field names and file count only) |

Refactor (P0, no behaviour change): move the bodies of B2 `update_employee_personal` /
`update_employee_sensitive` into `private.apply_personal_patch(p_org, p_employee, p_patch,
p_allowed text[], p_actor uuid, p_source text)` and `private.apply_sensitive_patch(...)`; the B2
public signatures, permissions, events and audit stay identical (B2 pgTAP must stay green).

Audit action names (new): `employee_file.uploaded`, `employee_folder.created`, `document.created`,
`document.reminded`, `document.cancelled`, `document.signed`, `file.downloaded`,
`preboarding.consented`, `preboarding.file_uploaded`, `preboarding.submitted`.

---

## 2. Storage policies

**Revised by the B3 security review: there is no `storage.objects` policy for `anon` or
`authenticated` on bucket `org-files`.** Only the server (secret-key client) reads and writes
objects. The first version had `org_files_select` / `org_files_insert` policies driven by a
`private.storage_object_access(name, level)` helper and uploaded with the user-token client.
Reproduced against a local stack with storage-api, a member using their own access token (the raw
JWT is in their `huma-at` cookie; any member can copy it from devtools, or sign in to Supabase Auth
with their password) plus the publishable key could:

- upload bytes that never went through `validateUpload` (HTML stored as `application/pdf`) and
  register them with `create_employee_file`, claiming `scanStatus: "clean"` and any sha256;
- list every object of their organization and self-sign a URL valid for 10 years that keeps working
  after suspension and skips `authorize_file_download` (no audit row, no infected-file block).

Both are closed by having no policy at all (`14_storage_policies` asserts it). The helper was
removed. Paths are still built only from uuids (`employeeObjectPath` / `documentObjectPath`
reject anything else, `storage.test.ts`), the module permission is checked by `requireModule`
before any byte is stored and again by the registering RPC, and a failed RPC removes the object
(3.6). Cost: a caller whose permission is revoked between `requireModule` and the RPC leaves an
object that the compensation removes (or that is logged as an orphan if the removal fails).

No UPDATE or DELETE path for members (objects are immutable; uploads use `upsert: false`;
deletes go through the server with the secret key, 3.6). Signed URLs are created with the admin
client after `authorize_file_download`. Preboarding uploads use the admin client after
`preboarding_reserve_upload`.

---

## 3. Server

### 3.1 Files

- `src/server/files/magic-bytes.ts` + `magic-bytes.test.ts`: `detectFileType(bytes: Uint8Array,
fileName: string): DetectResult`.
  - `{ ok: true, type, mime, ext }` with `type` in `pdf | png | jpeg | webp | docx | xlsx`, or
    `{ ok: false, code: "empty" | "too_large" | "unsupported_type" | "type_mismatch" }`.
  - Signatures: PDF `25 50 44 46 2D` (`%PDF-`) at offset 0; PNG `89 50 4E 47 0D 0A 1A 0A`; JPEG
    `FF D8 FF`; WEBP `RIFF` at 0 and `WEBP` at 8; DOCX/XLSX: ZIP local header `50 4B 03 04` at 0
    **and** a parsable end-of-central-directory record (last 65 557 bytes) whose central directory
    (file names are stored uncompressed) contains `[Content_Types].xml` and `word/document.xml`
    (docx) or `xl/workbook.xml` (xlsx), and **no** entry ending in `vbaProject.bin` (macro
    documents rejected) and no entry flagged encrypted (general purpose bit 0). Max 2 000 entries.
  - The extension of `fileName` (lowercased; `jpg` = `jpeg`) must match the detected type, else
    `type_mismatch`. The browser-declared MIME type is ignored.
  - Everything else (SVG, HTML, XML, GIF, HEIC, ZIP, OLE `.doc/.xls`, executables, text) →
    `unsupported_type`.
  - Tests: one minimal valid sample per type built in the test (no binary fixtures in git; a
    tiny stored-method ZIP writer helper in the test file), plus: HTML renamed `.pdf`, SVG,
    PDF renamed `.png` (`type_mismatch`), docx with `word/vbaProject.bin`, zip without
    `[Content_Types].xml`, truncated ZIP, empty file, 10 MiB + 1 byte.
- `src/server/files/sanitize.ts` + test: `sanitizeFileName(name: string, ext: string): string` —
  NFC, take the part after the last `/` or `\`, drop control characters and bidi overrides
  (U+200E/F, U+202A–202E, U+2066–2069), replace `<>:"/\|?*` and `%` with `_`, collapse
  whitespace, trim spaces and dots, cut the base to 120 characters, force the extension to the
  detected `ext`, empty base → `documento`. Used for `original_name` and the download name.
- `src/server/files/limits.ts` re-exports `src/lib/files/limits.ts` (4.1): `MAX_FILE_BYTES =
10 * 1024 * 1024`, `ALLOWED_FILE_TYPES` (type → mime, extensions), `DOCUMENT_FILE_TYPES =
["pdf"]`, `PREBOARDING_FILE_TYPES = ["pdf","png","jpeg","webp"]`, `RECORD_FILE_TYPES` = all six.
  Changing the limit = change the constant + the bucket in a new migration.
- `src/server/files/scanner.ts`:

  ```ts
  export type ScanVerdict = {
    status: "clean" | "infected" | "skipped" | "pending" | "not_scanned";
    engine?: string;
  };
  export interface FileScanner {
    readonly name: string;
    scan(
      bytes: Uint8Array,
      meta: { mime: string; size: number; sha256: string },
    ): Promise<ScanVerdict>;
  }
  export const noopScanner: FileScanner = {
    name: "none",
    scan: async () => ({ status: "not_scanned" }),
  };
  export function getScanner(): FileScanner; // returns noopScanner in B3; the single switch point
  ```

  Called after magic-byte validation and before storage upload. `infected` → reject with
  `file_infected`, nothing stored. Any other verdict is stored in `stored_files.scan_status`.

- `src/server/files/storage.ts`: `uploadObject(client, path, bytes, mime)` (`upsert: false`,
  `contentType: mime`, `cacheControl: "0"`), `removeObject(path)` (admin client),
  `signDownload(path, downloadName)` (admin client, `createSignedUrl(path, 60, { download })`).
  Bucket id constant `ORG_FILES_BUCKET = "org-files"`.
- `src/server/files/upload.ts`: `validateUpload(file: File, allowed: FileType[])` → reads
  `file.size` first (`> MAX_FILE_BYTES` → `too_large` without reading the body further), then
  `arrayBuffer()`, `detectFileType`, `sanitizeFileName`, `sha256` (WebCrypto), scanner. Returns
  `{ id: crypto.randomUUID(), bytes, mime, ext, originalName, sizeBytes, sha256, scanStatus }`.
- `src/server/files/errors.ts`: `FileError` (like `PeopleError`, sets the response status) and
  `mapFileDbError` (B2 `mapDbError` + the codes of 1.1).
- `src/server/files/service.ts` (records), `src/server/documents/service.ts`,
  `src/server/preboarding/service.ts`, `src/server/notifications/service.ts`: one function per
  server function. Authenticated services reuse `requireModule` from `src/server/people/context.ts`
  (same `PeopleContext`).
- `src/server/request-ip.ts`: `clientIp(): string | null` — `cf-connecting-ip` header first (set
  by Cloudflare, not spoofable behind it), else `getRequestIP()` **without** `xForwardedFor`
  (dev), filtered by the inet regex. P0 switches `requestIp()` in `src/server/people/context.ts`
  and the IP lookup in `src/server/auth/audit.ts` to it (today they trust the first
  `X-Forwarded-For` entry, which a client can forge).
- `src/lib/preboarding/consent.ts`: `PREBOARDING_CONSENT_VERSION` (`"2026-12-v1"`),
  `consentTemplate(locale)` (the raw template string from `src/locales/{es,en}/consent.ts`) and
  `consentHash(locale)` (sha256 hex of the template, before interpolation). Test pins
  `{version → es hash, en hash}`: editing the consent text without bumping the version fails CI.

### 3.2 Server functions

Inputs are zod schemas. FormData functions use
`formDataValidator(schema)` (new, in `src/lib/files/form-data.ts`): requires `data instanceof
FormData`, reads the text fields into an object, `file` must be a `File`, parses with zod; failure
→ `FileError("invalid")`. All authenticated functions use `.middleware([authMiddleware])` and
dynamic server imports, as `people.functions.ts`.

`src/lib/files.functions.ts` (Records + wizard):

- `listEmployeeFilesFn` (GET; records:view) — `{ employeeId: uuid }` →
  `{ files: EmployeeFileRow[]; folders: EmployeeFolderRow[] }` (from `employee_file_rows` /
  `employee_folders`, user client, ordered by `created_at desc`).
- `uploadEmployeeFileFn` (POST FormData; records:edit or payroll:edit) — fields
  `employeeId` (uuid), `name` (1..200, trimmed), `category` (slug) **or** `folderId` (uuid),
  `file` (File) → `{ file: EmployeeFileRow }`. Steps: validate (`RECORD_FILE_TYPES`), upload with
  the user client to `{org}/employees/{employeeId}/{id}`, then `create_employee_file`; if the RPC
  fails, `removeObject` (best effort, logged) and throw the mapped error.
- `createEmployeeFolderFn` (POST; records:edit) — `{ employeeId, name: 1..60 }` → `{ folder }`.
- `getFileDownloadUrlFn` (POST; member, the RPC decides) — `{ kind: "employee_file" |
"document_recipient", id: uuid }` → `{ url: string; expiresAt: string }`. POST because it writes
  audit; the response is never cached (no-store middleware).

`src/lib/documents.functions.ts`:

- `listDocumentsFn` (GET; documents:view) — none → `{ rows: DocumentRow[] }` (all rows of the
  org, newest first, read in pages with the B2 `.range()` loop of `src/server/people/roster.ts`
  because PostgREST `max_rows` is 1000; hard cap 5 000).
- `createDocumentFn` (POST FormData; documents:edit) — fields `name` (1..200), `category` (slug),
  `message?` (≤ 2000), `dueDate?` (isoDate, ≥ org today), `recipientIds` (JSON array string of
  1..200 uuids), `file?` (File, `DOCUMENT_FILE_TYPES`) → `{ documentId: string; count: number }`.
  Upload to `{org}/documents/{id}` with the user client, then `create_document`; compensation as
  above. File stays optional, as today (a send can exist without a stored PDF; download disabled).
- `remindDocumentFn` / `cancelDocumentFn` / `markDocumentSignedFn` (POST; documents:edit) —
  `{ recipientId: uuid }` → `{ remindedAt }` / `{ ok: true }` / `{ signedOn }`.

`src/lib/preboarding.functions.ts` (**public**, no `authMiddleware`; CSRF request middleware
still applies; admin client; token hashed with `hashInviteToken`; IP from `clientIp()`):

- `resolvePreboardingFn` (GET) — `{ token: 20..100 }` →
  `{ status: "ok"; firstName; orgName; collectSensitive; consented; uploadsRemaining; bytesRemaining }
| { status: "invalid" | "completed" | "rate_limited" }`. DB failure throws `failed` (the page's
  retry card).
- `consentPreboardingFn` (POST) — `{ token, accepted: true, consentVersion, locale: "es"|"en" }` →
  `{ ok: true }`. Rejects a `consentVersion` different from `PREBOARDING_CONSENT_VERSION`
  (`consent_outdated`, the page reloads). The server computes the hash; user agent from the
  request header, cut to 300.
- `uploadPreboardingFileFn` (POST FormData) — fields `token`, `name` (1..200), `category` (slug),
  `file` → `{ fileId }`. Order: validate file (`PREBOARDING_FILE_TYPES`) → `preboarding_reserve_upload`
  → upload with the admin client → `preboarding_commit_upload` (on failure `removeObject`).
- `submitPreboardingFn` (POST) — `{ token, personal: PreboardingPersonal, sensitive?: PreboardingSensitive }`
  (5.4) → `{ ok: true }`.

`src/lib/org-notifications.functions.ts`:

- `listOrgNotificationsFn` (GET; member) — none → `{ items: OrgNotificationRow[] }`: last 30
  visible and not dismissed by the caller, with `read` from the caller's state row.
- `markOrgNotificationsFn` (POST; member) — `{ ids?: uuid[] (max 100); action: "read" | "dismiss" }` → `{ ok: true }`.

`src/lib/people.functions.ts` (P0 edits): `issuePreboardingLinkFn` input gains
`collectSensitive?: boolean`; when omitted the server uses `ctx.access.records === "edit"`
(so `dashboard.onboarding.tsx`, which is in no group, keeps working unchanged and records
editors' links collect document/CUIL). `true` without records:edit → `forbidden`.
`resolvePreboardingTokenFn` stays (deprecated) until P2 deletes it.

### 3.3 Error codes

`FileErrorCode` in `src/lib/files/types.ts` with `FILE_ERROR_STATUS`; client messages in
`src/locales/{es,en}/files.ts` under `files.errors.<code>`.

| Code                 | HTTP | When                                                                                                |
| -------------------- | ---- | --------------------------------------------------------------------------------------------------- |
| `unauthenticated`    | 401  | no session (authenticated functions)                                                                |
| `forbidden`          | 403  | module permission                                                                                   |
| `not_found`          | 404  | row missing / other org / no stored file                                                            |
| `invalid`            | 400  | zod / constraint / preboarding `invalid` status                                                     |
| `too_large`          | 413  | file > 10 MiB, or request over the request-middleware limit                                         |
| `unsupported_type`   | 415  | magic bytes not in the allowlist for this flow                                                      |
| `type_mismatch`      | 415  | extension does not match the content                                                                |
| `file_infected`      | 422  | scanner verdict (unreachable with `noopScanner`)                                                    |
| `file_blocked`       | 409  | download of an infected file                                                                        |
| `invalid_transition` | 409  | document not `pending`                                                                              |
| `duplicate_folder`   | 409  | custom folder name exists for this employee                                                         |
| `duplicate_document` | 409  | preboarding submit hit `employee_sensitive_org_document_key`; generic message, never confirms whose |
| `quota_exceeded`     | 409  | preboarding link upload limits                                                                      |
| `consent_required`   | 409  | preboarding upload/submit before consent                                                            |
| `consent_outdated`   | 409  | consent version changed since the page loaded                                                       |
| `link_invalid`       | 410  | preboarding `invalid` / `completed` after the page loaded                                           |
| `rate_limited`       | 429  | preboarding rate limit                                                                              |
| `storage_failed`     | 502  | Storage API error on upload/sign                                                                    |
| `failed`             | 500  | anything else (logged with code, never with personal data)                                          |

### 3.4 Upload and download flows

Upload (app):

```
browser --FormData--> uploadEmployeeFileFn / createDocumentFn
  1 request middleware: multipart + Content-Length > MAX_UPLOAD_REQUEST_BYTES → 413 (3.5)
  2 authMiddleware → requireModule (403 before any validation or storage call)
  3 validateUpload: size → magic bytes → sanitize → sha256 → scanner
  4 admin-client upload to org-files/{uuid path}  (no storage policy for users, 2)
  5 RPC create_employee_file / create_document     (permission again, object check, audit, one tx)
  6 RPC error → admin removeObject(path), throw mapped error
```

Download:

```
browser --POST {kind,id}--> getFileDownloadUrlFn
  1 RPC authorize_file_download (permission + row visibility + infected check + audit, one tx)
  2 admin createSignedUrl(path, 60, { download: download_name })
  3 → { url } ; client: window.location.assign(url)  (Supabase origin, attachment)
```

The signed URL is never stored in React Query (use a mutation, not a query) and never logged.
Uploaded files are **never** rendered on the app origin: no `blob:` URLs, no `<img>`/`<iframe>`/
`<object>` of uploaded content, no `window.open` of a blob. "Ver" on a stored file opens the
existing metadata dialog with a download button (4.3); inline preview on the storage origin is
deferred until scanning exists.

Why through the Worker (not signed upload URLs): validation (magic bytes, size, type, scanner)
must happen **before** the object is reachable. With a signed upload URL the browser writes the
object first and the server would have to re-download it to validate, leaving a window where an
unvalidated object exists and needing a quarantine state. Through a server function the Worker
holds the bytes (10 MiB, well inside the 100 MB request limit and the 128 MB isolate memory),
validates, then writes. Cost: the upload is proxied once through the Worker.

### 3.5 Request size guard

`src/start.ts` gets a request middleware `uploadSizeGuard` (after `csrfMiddleware`): for
server-function requests with `content-type` `multipart/form-data`, reject with 411 when
`content-length` is missing and with 413 when it is `> MAX_UPLOAD_REQUEST_BYTES = MAX_FILE_BYTES + 256 KiB`.
This runs before `request.formData()` buffers the body.

### 3.6 Storage is not transactional with Postgres

- Order is always: validate → upload object → RPC. The RPC proves the object exists (by reading
  `storage.objects`) before inserting metadata, so metadata never points to a missing object.
- RPC failure after upload → the server removes the object through the Storage API (admin
  client). If that also fails the object is an orphan (logged with its path).
- Orphans also appear when an organization or employee is deleted (DB cascade does not reach
  Storage) and when a preboarding commit fails after reserve. A sweep (objects under `org-files`
  with no `stored_files` row and older than 24 h, plus prefixes of deleted orgs) is **deferred**
  to B4 (Cron Triggers). Document it in `docs/AUTH.md`.
- Delete of files by users is not offered in B3. When added: tombstone the metadata row in the
  RPC, then remove the object through the API.
- **Supabase Storage objects are not part of database backups / PITR.** A DB restore can bring
  back metadata whose objects are gone, or lose metadata for existing objects. Replication of the
  bucket to Cloudflare R2 is a later item (documented, not built).

---

## 4. Client data layer

`QueryClient` and SSR integration from B2 (do not create another). Query keys always scoped by
org. Mutations invalidate their own key family; uploads that change what Records shows also
invalidate `['files', orgId, 'employee', employeeId]`.

### 4.1 Files (P0)

- `src/lib/files/limits.ts`: constants of 3.1 plus `acceptAttr(types)` (`".pdf,.png,..."` +
  MIME list for `<input accept>`) and `precheckFile(file, types): FileErrorCode | null`
  (extension + size, UX only; the server is authoritative).
- `src/lib/files/types.ts`: `EmployeeFileRow { id; employeeId; name; category: DocCategorySlug |
null; folderId: string | null; folderName: string | null; source: "record" | "signature" |
"preboarding"; uploadedAt: string; hasFile: boolean; fileName: string | null; sizeBytes: number |
null; mimeType: string | null; scanStatus: FileScanStatus | null }`, `EmployeeFolderRow { id;
employeeId; name; createdAt }`, `DocumentRow` (4.2), `OrgNotificationRow`, `FileErrorCode`.
- `src/lib/files/queries.ts`: `filesKeys.employee(orgId, employeeId) = ['files', orgId, 'employee', employeeId]`,
  `documentsKeys.list(orgId) = ['documents', orgId, 'list']`,
  `orgNotificationsKeys.list(orgId) = ['org-notifications', orgId]` + `queryOptions` factories.
- `src/lib/files/hooks.ts`:
  - `useEmployeeFiles(employeeId | null)` → `{ files: EmployeeFileRow[]; folders: EmployeeFolderRow[]; isLoading }` (`useQuery`, disabled when null or when the caller lacks records:view).
  - `useFileActions()` → `{ uploadEmployeeFile({ employeeId, name, category?, folderId?, file }), createFolder(employeeId, name), download(kind, id) }`.
    Each rejects with `FileActionError(code)`; `download` calls `getFileDownloadUrlFn` and
    `window.location.assign(url)`.
  - `fetchEmployeeFiles(queryClient, orgId, employeeId)` for one-off reads (record sheet).
- `src/lib/documents/{hooks,status}.ts`: `useDocuments()` → `DocumentRow[]` with
  `status` derived by `deriveDocumentStatus(row, useOrgToday())`; `useDocumentActions()` →
  `{ create({ name, category, message?, dueDate?, recipientIds, file? }), remind(id), cancel(id), markSigned(id) }`.
- `src/lib/org-notifications/hooks.ts`: `useOrgNotifications()` → `OrgNotificationRow[]`
  (`staleTime 60_000`, refetch on focus; empty array while loading, never suspends the shell);
  `useOrgNotificationActions()` → `{ markRead(id), markAllRead(), dismissAll() }`.

### 4.2 Shapes kept close to today's components

`DocumentRow` mirrors `SignDoc` in `dashboard.documents.tsx`:

```ts
type DocumentRow = {
  id: string; // recipient id (was "D-...")
  documentId: string;
  name: string;
  category: DocCategorySlug; // was `type` (Spanish name); display via docCategoryLabel
  recipientId: string; // employee uuid (recipients were names)
  recipient: string; // employee full name
  recipientEmail: string;
  sentAt: string; // ISO date (sent_on)
  dueDate?: string;
  signedAt?: string; // signed_on
  status: "pending" | "signed" | "expired" | "cancelled";
  message?: string;
  hasFile: boolean; // replaces fileId
  remindedAt?: string;
};
```

Records keeps its `DocFolder` UI; it builds folders from `DEFAULT_FOLDERS` (now without sample
files) + `folders`, and puts each `EmployeeFileRow` in the default folder whose id equals
`category`, or in the custom folder whose id equals `folderId`.

### 4.3 Today → B3 mapping

| Today                                                                        | B3                                                                                                             |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | --- | ----------------------------------------------------------------------------- |
| `useRecordDocs()` + `docBelongsTo` / legacy file-number keys                 | `useEmployeeFiles(r.id)` (keyed by employee uuid only; legacy keys gone)                                       |
| `addRecordDoc(...)` + `saveFile(doc.id, file)` (Records upload wizard)       | `await actions.uploadEmployeeFile({ employeeId, name, category / folderId, file })`                            |
| `readCustomFolders` / `writeCustomFolders` (`huma-legajo-folders`)           | `folders` from `useEmployeeFiles`, `await actions.createFolder(employeeId, name)`                              |
| `viewFile(docId)` (blob in a new tab, same origin)                           | removed; "Ver" opens the metadata dialog, which offers "Descargar" when `hasFile`                              |
| `downloadFile(docId, name)`                                                  | `actions.download("employee_file", row.id)` / `("document_recipient", row.id)`                                 |
| record sheet `recordDocs.filter(docBelongsTo)`                               | `await fetchEmployeeFiles(...)` on click                                                                       |
| `readDocs()` / `writeDocs()` / `DEMO` (`huma-documents`)                     | `useDocuments()`; demo rows only from the seed                                                                 |
| documents `addDoc(draft, file)` with `recipient: names.join("                |                                                                                                                | ")` | `actions.create({ ..., recipientIds })` (picker values become employee uuids) |
| `cancel(id)` / `markSigned(id)` + `pushSignedToRecords` + `remindedAt` local | `actions.cancel` / `actions.markSigned` (server files the record entry) / `actions.remind` after opening Gmail |
| `emailOf(name)` for reminders                                                | `row.recipientEmail`                                                                                           |
| `addPreboardingUploads(...)` (preboarding page)                              | `uploadPreboardingFileFn` per file + `submitPreboardingFn` (5)                                                 |
| wizard step 4 `addRecordDoc` + `saveFile` after `hire`                       | after a successful `hire`, `uploadEmployeeFile` per file, sequentially (5.6)                                   |
| notifications popover `useNotifications()` only                              | `useNotifications()` (client) + `useOrgNotifications()` (server), merged (4.4)                                 |

### 4.4 Notifications popover merge

Server items map to the popover's `Notif` with `icon = UserPlus`, `title =
t("shell.notifications.preboardingSubmittedTitle")`, `body =
t("shell.notifications.preboardingSubmittedBody", { name, files })`, `time` formatted from
`createdAt` (relative day + time in the active language), `to = "/dashboard/onboarding"`. Order:
server items (newest first) above client items. Unread count = both. Clicking a server item calls
`markRead(id)`; "mark all read" and "clear" call the client store **and**
`markAllRead()` / `dismissAll()`. Members without `onboarding:view` simply get no server items.

### 4.5 Shared helpers (P0)

`src/lib/doc-categories.ts` adds: `DocCategorySlug`, `DOC_CATEGORY_SLUGS`,
`slugFromCategory(spanishName)`, `categoryFromSlug(slug)` (Spanish stored name),
`docCategoryLabelBySlug(slug, t)`. Existing exports stay (the wizard/preboarding still list
`DOC_CATEGORIES` for selects until their groups switch to slugs).

`src/lib/legacy-storage.ts` adds `clearLegacyFileStorage()`: removes `huma-legajo-docs`,
`huma-preboarding-uploads`, `huma-legajo-folders`, `huma-documents` and calls
`indexedDB.deleteDatabase("huma-files")` (client only, swallow errors). Content is demo data,
not migrated. Written in P0, **called only in P2** from `dashboard-shell.tsx`.

---

## 5. Preboarding public flow

### 5.1 Decision: service-role RPCs authorised by the token hash

The public server functions call `service_role`-only RPCs with the token hash. Rejected: an
`anon`-executable RPC. A grant to `anon` cannot be restricted to "only through our server
function" (anyone with the publishable key can call PostgREST directly), the IP would be
client-supplied, and it breaks the B1/B2 invariant (tested in `01_rls_and_anon` / `07_people_rls`)
that `anon` can execute nothing. Rejected too: multiple service-role table writes from TS (no
atomicity between personal data, consent, link closing, notification and audit). Each RPC
re-validates the token inside its own transaction with the link row locked, so a concurrent
submit or revoke cannot slip through.

### 5.2 Page flow (`/preboarding/$token`)

1. **Loader** (SSR): length check (20..100), then `resolvePreboardingFn`. `invalid` → existing
   invalid card; `completed` → new "ya enviaste tus datos" card; `rate_limited` → new "probá en
   unos minutos" card; thrown error → existing retry card.
2. **Consent step** (when `consented` is false): welcome with `firstName`, the consent text
   (`consent.preboarding.text`, interpolated with `orgName`), a required checkbox, "Continuar" →
   `consentPreboardingFn`. Nothing else is sent before this succeeds.
3. **Form step**: personal data form (5.4; sensitive block only when `collectSensitive`) and the
   existing upload list (drag & drop, name + category per file). Accept attribute and client
   precheck from `PREBOARDING_FILE_TYPES` (PDF, JPG, PNG, WEBP; phone photos of documents
   included). Shows `uploadsRemaining`.
4. **Submit**: uploads the pending files one by one with `uploadPreboardingFileFn` (each success
   is marked done locally so a retry never re-uploads it), then `submitPreboardingFn`. Any error
   stops, shows `files.errors.<code>` and keeps the form. `duplicate_document` highlights the
   document field with the generic message. Submission requires consent and at least one filled
   field or one file.
5. **Done**: existing success card. The link is closed (`completed_at`); reloading shows the
   `completed` card.

The page never shows stored data: it is write-only for the link holder (no prefill, no list of
earlier uploads beyond the current session).

### 5.3 Rate limits (DB counters, `private.rate_limit_hit`)

| RPC                          | Per IP                                                                | Per token                |
| ---------------------------- | --------------------------------------------------------------------- | ------------------------ |
| `preboarding_resolve`        | 60 / 10 min (all tokens) and 20 / 10 min for calls that end `invalid` | 120 / hour               |
| `preboarding_consent`        | 20 / hour                                                             | 10 / hour                |
| `preboarding_reserve_upload` | 40 / hour                                                             | 20 / hour (+ link quota) |
| `preboarding_commit_upload`  | (covered by reserve)                                                  | (covered by reserve)     |
| `preboarding_submit`         | 20 / hour                                                             | 10 / hour                |

The invalid-per-IP bucket is checked first on every resolve with `private.rate_limit_peek` and
incremented with `private.rate_limit_hit` only when the outcome is `invalid`: an IP that guessed 20 bad tokens is blocked for the window even for valid ones.
Limits are constants in the migration. The rate limiter is per Postgres, so it works across
Worker isolates. Known limit: the IP is `cf-connecting-ip`; NAT'd users share a bucket.

"Per IP" means per IPv4 address (IPv4-mapped IPv6 included) and per **/64** for IPv6
(`private.pb_ip_bucket`): a single subscriber usually controls a whole /64, so per-address
buckets could be rotated for free. The per-IP buckets are checked first; the per-token counter
is incremented only once the hash matches a link row (`pb:<action>:tok:<token_hash>`), so calls
with random hashes never create rows in `private.rate_limits` (unbounded growth from a
blocked IP) and only the IP buckets apply to them.

### 5.4 Fields the new hire may fill

Zod in `src/lib/preboarding/schemas.ts`, reusing B2 field schemas from `src/lib/people/schemas.ts`.

- `PreboardingPersonal` → `employee_personal`: `personalEmail, phone, nationality,
residenceCountry, hasChildren, childrenCount, nativeLanguage, secondaryLanguages,
hasUniversity, career`. All optional; an omitted key leaves the stored value untouched; values
  sent overwrite (HR sees the change in the lifecycle event).
- `PreboardingSensitive` → `employee_sensitive` (only when the link has `collect_sensitive`):
  `documentType, documentNumber, cuil, emergencyContacts (max 5)`. Bank data is **not** collected
  in preboarding (fraud-prone, HR enters it).
- Never: names, work email, position, dates, gender, birth date, bank data, anything health
  related.

`collect_sensitive` is decided when the link is issued: `issuePreboardingLinkFn` default =
issuer has records:edit (3.2). The wizard passes it explicitly (`canSensitive`).

### 5.5 Consent (Ley 25.326)

Namespace `src/locales/{es,en}/consent.ts` (P0-owned), key `preboarding.text`, Spanish draft
(must be reviewed by counsel before launch; any change bumps `PREBOARDING_CONSENT_VERSION`):

> Autorizo a {orgName} a tratar los datos personales y la documentación que cargo en este
> formulario con la finalidad de gestionar mi incorporación y mi relación laboral. Los datos se
> guardan en HUMA, la plataforma que usa la empresa, y no se ceden a terceros salvo obligación
> legal. Completar el formulario es voluntario; si no lo hago, la empresa me pedirá los datos por
> otro medio. Puedo ejercer mis derechos de acceso, rectificación, actualización y supresión ante
> la empresa (Ley 25.326). La Agencia de Acceso a la Información Pública, órgano de control de la
> Ley 25.326, atiende las denuncias y reclamos relacionados con el incumplimiento de las normas
> sobre protección de datos personales.

Plus `preboarding.checkbox` ("Leí y acepto el tratamiento de mis datos personales") and an
English translation. Stored per submission: version, locale, sha256 of the template, org name,
timestamp, IP, user agent (1.4).

### 5.6 Wizard (new-hire) behaviour

- Step 4 keeps its UI; `accept` and the client precheck use `RECORD_FILE_TYPES`; rejected files
  show `files.errors.unsupported_type` / `too_large` at selection time.
- After a successful `hire`, the wizard uploads the selected files sequentially with
  `uploadEmployeeFile({ employeeId: hired.id, name, category: slug, file })`. Failures do not undo
  the hire: the wizard still closes with the hire toast and adds one error toast
  `newHire.toasts.uploadsFailed` with the count ("se pueden subir desde Legajos").
- Payroll-only editors (no records:edit) can upload at hire (1.6) but cannot see the files later.
- Drafts keep only `{ name, category }` per file, as in B2 (files are not stored with drafts).
- `actions.preboardingLink({ id })` → passes `collectSensitive: canSensitive` (P0 extends
  `usePeopleActions().preboardingLink` with an optional second argument).

---

## 6. Seed (`scripts/seed-demo.ts`, P0)

Extend the existing seed (same guard, same idempotency rules, `--dry-run` counts):

- **Record samples**: for the ten preset employees (`LG-0001`…`LG-0010`) that have **no**
  `employee_files` yet, insert metadata-only rows (`file_id` null, `source = 'record'`) mirroring
  today's `DEFAULT_FOLDERS` sample names per category slug (`DNI.pdf`, `Contrato.pdf`, …).
- **Documents**: the five `DEMO` documents of `dashboard.documents.tsx` (`external_ref`
  `D-1001`…`D-1005`, no file), each with one recipient matched by full name in the org (skip with a
  warning when not exactly one match). Dates are **relative to the run date**
  (like B2 upcoming hires), so the demo keeps today's mix: `D-1001`/`D-1002` pending, sent 3 and 5
  days ago, due in 5 and 3 days; `D-1003` pending, sent 20 days ago, due 12 days ago (shows
  expired); `D-1004`/`D-1005` signed (sent 60/90 days ago, signed 3/2 days after sending) with
  their `employee_files` signature rows. Frozen at the first run, like the B2 seed.
- No storage objects, no preboarding data, no notifications. Inserts with the secret-key client
  (`service_role` grants of 1.6), one `audit_log` row `files.seeded` with counts.

The sample data moves out of client code: `DEFAULT_FOLDERS` loses its `files` arrays and the
documents `DEMO` constant is deleted (P1 groups). The seed keeps its own copy of the sample names
in `scripts/seed-data/files.ts` (P0).

---

## 7. Ownership

### 7.1 P0 Foundation owns (frozen for P1)

- `supabase/migrations/20261206000000_files_preboarding.sql`;
  `supabase/tests/database/12_files_rls.test.sql`, `13_files_rpcs.test.sql`,
  `14_storage_policies.test.sql`, `15_documents.test.sql`, `16_preboarding_public.test.sql`,
  `17_org_notifications.test.sql`; the signature line in `07_people_rls.test.sql`.
- `src/server/files/*`, `src/server/documents/*`, `src/server/preboarding/*`,
  `src/server/notifications/*`, `src/server/request-ip.ts`, `src/server/people/context.ts`
  (`clientIp`), `src/server/people/service.ts` (preboarding link), `src/server/auth/audit.ts` (`clientIp`).
- `src/lib/files.functions.ts`, `src/lib/documents.functions.ts`,
  `src/lib/preboarding.functions.ts`, `src/lib/org-notifications.functions.ts`,
  `src/lib/people.functions.ts`, `src/lib/people/schemas.ts`, `src/lib/people/actions.ts`
  (`preboardingLink(person, opts?)`).
- `src/lib/files/*`, `src/lib/documents/*`, `src/lib/preboarding/*`,
  `src/lib/org-notifications/*` (with their tests).
- `src/lib/doc-categories.ts`, `src/lib/legacy-storage.ts`, `src/lib/file-store.ts`,
  `src/lib/record-store.ts`, `src/lib/notification-store.ts`, `src/start.ts`.
- `src/locales/{es,en}/files.ts` (new: `files.errors.*`, shared upload hints, download dialog
  texts) and `src/locales/{es,en}/consent.ts` (new).
- `scripts/seed-demo.ts`, `scripts/seed-data/*`, `.github/workflows/ci.yml`, `supabase/config.jsonc`,
  `docs/B3-DESIGN.md`, `docs/AUTH.md`, `docs/DATA.md`, `src/components/dashboard-shell.tsx` (P2 only).

### 7.2 P1 groups (exactly three)

Each group: replace `record-store` / `file-store` / localStorage usage with the hooks of section
4, keep Spanish on screen identical where behaviour does not change, add i18n keys only to its own
namespace files (append-only, es/en parity), show `files.errors.<code>` for failures, run all
checks.

| Group                | Files (exclusive)                                                                                                                                                                                                             | Notes                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `records`            | `src/routes/dashboard.records.tsx`, `src/locales/{es,en}/records.ts`                                                                                                                                                          | 4.2/4.3; `DEFAULT_FOLDERS` without sample files, id `desempeno` → `evaluations`; folders/uploads behind records:edit (upload also payroll:edit, but the button lives in the detail panel which needs records:view); "Ver" → metadata dialog + download; record sheet via `fetchEmployeeFiles`; upload wizard `accept` + precheck; remove `useRecordDocs`, `viewFile`, `saveFile`, `downloadFile`, legacy key helpers |
| `documents`          | `src/routes/dashboard.documents.tsx`, `src/locales/{es,en}/documents.ts`                                                                                                                                                      | `useDocuments` / `useDocumentActions`; delete `DEMO`, `readDocs`, `writeDocs`, `pushSignedToRecords`; recipient picker values = employee uuids from `usePayrollModel().active`, labels = names; type filter by slug with Spanish labels; PDF-only accept + precheck; reminder keeps the Gmail compose link, then `actions.remind`; `notify.signed` stays client-side after `markSigned` resolves                     |
| `preboarding+wizard` | `src/routes/preboarding.$token.tsx`, `src/components/new-hire-wizard.tsx`, `src/components/notifications-popover.tsx`, `src/locales/{es,en}/preboarding.ts`, `src/locales/{es,en}/newHire.ts`, `src/locales/{es,en}/shell.ts` | 5.2–5.6 and 4.4; new preboarding keys for consent step, form labels, completed / rate-limited cards, allowed types (the old `onlyPdf` key stays unused, not edited); wizard upload step and post-hire upload loop only (rest of the wizard untouched)                                                                                                                                                                |

`src/routes/dashboard.onboarding.tsx` is in no group and must not change (3.2 keeps
`issuePreboardingLinkFn` backward compatible).

### 7.3 Order

P0 merges first (P1 builds on its hooks). The three P1 groups can merge in any order: until a
group lands, its module keeps reading the old local stores, which P0 does not delete.

### 7.4 P2 Cleanup

Delete `src/lib/record-store.ts`; reduce `src/lib/file-store.ts` to `downloadBlob` (still used by
analytics, survey report and the record sheet); remove `resolvePreboardingTokenFn` and its
schema; call `clearLegacyFileStorage()` next to `clearLegacyPeopleStorage()` in
`dashboard-shell.tsx`; `grep` shows no `record-store`, `saveFile`, `getFile`, `viewFile`,
`indexedDB` or `huma-documents` in `src/` (except `legacy-storage.ts`); update `docs/DATA.md`
("Qué vive en la base" + "Qué sigue en el navegador") and `docs/AUTH.md` limitations.

---

## 8. CI

Evidence (0.1) says the storage schema exists without `storage-api`, so the `Database tests` job
should need **no change**: storage policies and RPCs are tested in pgTAP by inserting rows into
`storage.objects` directly as `postgres` (and removing them with
`set local storage.allow_delete_query = 'true'` where a test needs it).

P0 confirms with check 4 of 0.1. Outcomes:

- Works with the current `-x` list → leave `ci.yml` untouched; say so in the P0 report.
- Storage schema missing after `db reset` → remove `storage-api` (only) from the `-x` list in
  `ci.yml` and re-run the same command locally on the private stack. Keep `kong` and `postgrest`
  excluded (pgTAP does not need HTTP).

No Storage API integration test runs in CI (it would need the HTTP stack). The Storage behaviour
is covered by 0.1 checks (manual, recorded in the P0 report) and by the P1 definition of done.

pgTAP coverage (P0):

- `12_files_rls`: anon has no access to any new table/view/function; tenant isolation across all
  new tables and views; visibility matrix per module (records/documents/onboarding view/none);
  `authenticated` cannot insert/update/delete any new table; `stored_files` area rule.
- `13_files_rpcs`: `create_employee_file` / `create_employee_folder` deny without permission and
  with a foreign `p_org`; payroll:edit may upload, payroll:view may not; object check
  (`object_mismatch` on missing object, wrong size, wrong mime, wrong path); folder of another
  employee rejected; duplicate folder `23505` with the named constraint; audit written in the same
  tx; `authorize_file_download` per kind, `file_blocked` for infected, audit row.
- `14_storage_policies` (revised, section 2): no `storage.objects` policy mentions org-files or
  targets anon/authenticated/public; no member (any role, module level or org) can select or
  insert any path (including traversal); anon denied; no update/delete; service_role sees objects.
- `15_documents`: create with recipients of another org → `not_found`; transitions
  (`invalid_transition` from signed/cancelled); `mark_document_signed` files exactly one
  `employee_files` row; `document_rows.display_status = 'expired'` boundary (due today = pending,
  yesterday = expired).
- `16_preboarding_public`: functions not executable by anon/authenticated; resolve states
  (ok/invalid/expired/revoked/completed); rate limits (counter persists after an `invalid` or
  `rate_limited` result; per-IP invalid bucket blocks a valid token); consent required before
  reserve/submit; quota (11th file, 50 MiB); submit applies only allowlisted keys, rejects
  sensitive without `collect_sensitive`, rejects bank keys, closes the link and revokes siblings,
  writes events with null actor, one notification and audit; duplicate document returns status and
  leaves data untouched; `issue_preboarding_link` with `p_collect_sensitive = true` needs
  records:edit.
- `17_org_notifications`: visibility by module; states only for self; `mark_org_notifications`
  with null ids touches only visible rows.

---

## 9. Docs (P0, Spanish, in `docs/AUTH.md` "Limitaciones actuales" and `docs/DATA.md`)

- **Antivirus: brecha conocida.** Workers cannot run ClamAV; there is no scanner yet
  (`noopScanner`). Every file is stored as `not_scanned` and only downloaded as attachment from the
  Supabase domain. Adding a scanner = implement `FileScanner` (no new paid service without the
  owner's approval).
- **Storage fuera de los backups.** Objects are not covered by DB backups/PITR; R2 replication is
  pending.
- **Huérfanos.** Org/employee deletion and failed compensations leave objects; the sweep is B4.
- **`download=` no es un control** (0.1); the controls are origin, TTL, content type and allowlist.
- **Preboarding**: replace the "sin rate limit propio" bullet with the real limits (5.3), the
  one-time link, write-only page and consent storage.
- **IP**: `cf-connecting-ip`; behind other proxies the IP may be the proxy's.
- **Quota per organization** not enforced (Supabase plan storage limit applies).

---

## 10. Deferred

- Antivirus scanner (interface only), inline preview of `clean` files on the storage origin.
- Deleting files/folders/documents, renaming, moving between folders; orphan sweep (B4 cron).
- R2 replication / backups of Storage; per-organization storage quota.
- Real e-signature (provider, signature evidence); reminder emails and HR email notifications (B4,
  SMTP); server-side persistence of the client notifications (`notification-store`).
- Rate limiting of authenticated uploads/downloads (members are invited users; audit covers them).
- Preboarding: bank data, birth date / gender, editing after submit, multiple submissions,
  resumable sessions, HEIC images, DOC/XLS and macro-enabled Office files.
- Column-level encryption of sensitive data (from B2).
- Templates, surveys, calendar custom events (B5).

---

## 11. Definition of done (per agent)

`bun run typecheck`, `bun run lint` (0 errors), `bunx vitest run`, `bun run format:check`,
`bun run build`. P0 also: 0.1 checks recorded in the P0 report, `bunx supabase db reset` +
`bunx supabase test db` green (B1/B2 tests unchanged except the 07 signature line),
`bunx supabase db lint --schema public,private` clean, `admin:seed-demo` twice against a local org
(second run inserts 0). P1: the module works under `bunx --bun vite dev` against a local stack
**with storage-api running**, with an owner and with a `member` that has only the module's `view`
permission (read-only: no upload/send buttons; direct calls 403); uploads of an HTML file renamed
`.pdf` are rejected with the unsupported-type message; downloads arrive from the Supabase origin
as attachments. The `preboarding+wizard` group also tests the public flow on a separate
`*.localhost` hostname without a session: consent → form → uploads → submit → link closed, and the
notification appears in the popover of an owner.
