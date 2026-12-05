# B2 design: people in the database

Status: **binding contract** for every B2 agent. If an implementation detail is not covered
here, follow the B1 patterns (`docs/AUTH.md`, `supabase/migrations/20261204000100_auth_tenancy.sql`,
`src/server/invitations/*`, `src/lib/invitations.functions.ts`). If something here is
impossible, stop and report it; do not improvise a different contract.

Goal of B2: the people roster and its lifecycle (hire → onboarding → active → offboarding →
exit) move from `localStorage` (`src/lib/people-store.ts` + seeds in `sample-data.ts` /
`demo-roster.ts`) to Postgres, isolated per organization with RLS, keyed by a stable employee
uuid instead of by name. Files, documents, surveys, templates and calendar custom events stay
client-side until B3/B5.

Language rules: tables, columns, enums, functions, identifiers and comments in English. UI
strings only through `src/locales/{es,en}/<ns>.ts`; what Spanish users see does not change.

---

## 0. Phases

| Phase         | Who                                         | What                                                                                                                                                                                                 |
| ------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0 Foundation | one agent                                   | Sections 1–4 and 6: migration, pgTAP, server functions, hooks, mapping, model, seed, org today, notification store, test fixtures. No module UI changes except the files listed for P0 in section 5. |
| P1 Modules    | parallel agents, one per group in section 5 | Swap each module to the hook layer. Only touch the files of your group.                                                                                                                              |
| P2 Cleanup    | one agent                                   | Delete `people-store.ts` and the legacy `payrollModel(state, today)`, remove seed imports from client code, final docs.                                                                              |

P1 agents must not edit shared files (list in 5.1). If a shared file needs a change, report it
instead.

---

## 1. SQL schema

One migration: `supabase/migrations/20261205000000_people.sql`. Conventions copied from B1:
`set search_path = ''` on every function, fully qualified names, `private` schema for helpers,
RLS **enabled and forced** on every new table, explicit grants (default privileges already
revoke everything from `anon`/`authenticated`).

### 1.1 Write model (decision)

- `authenticated` gets **SELECT only** on every B2 table/view. No INSERT/UPDATE/DELETE grants.
- All writes go through `public.*` RPC functions declared `security definer`,
  `set search_path = ''`, `revoke all ... from public, anon`, `grant execute ... to authenticated`.
  Each RPC, in one transaction:
  1. takes `p_org uuid` as first argument and loads the target row with `for update`,
     requiring `row.organization_id = p_org` (else `not_found`);
  2. checks `private.can_access(p_org, <module>, 'edit')` (else raise `42501`);
  3. validates the transition / input;
  4. mutates the tables;
  5. appends to `employment_lifecycle_events` (directly; definer);
  6. calls `private.write_audit(p_org, <action>, 'employee', <id>::text, <metadata>, p_ip)`.
     Audit is therefore atomic with the change. The TS `writeAudit` (admin client) is **not** used
     for B2 mutations; it is only used for read audits (`employee_sensitive.viewed`).
- `service_role` gets `select, insert, update` on the tables (seed and preboarding resolver).
- Reads go through the user-token client (`createUserClient`), so RLS applies.

Error convention inside RPCs:

| Situation                  | SQL                                                            | Server code                |
| -------------------------- | -------------------------------------------------------------- | -------------------------- |
| no permission              | `raise ... using errcode = '42501'`                            | `forbidden` (403)          |
| row missing / other org    | `raise exception 'not_found' using errcode = 'P0002'`          | `not_found` (404)          |
| invalid transition         | `raise exception 'invalid_transition' using errcode = 'P0001'` | `invalid_transition` (409) |
| checklist version mismatch | `raise exception 'stale_version' using errcode = 'P0001'`      | `stale_version` (409)      |
| duplicate work email       | unique violation `23505` on `employees_org_work_email_key`     | `duplicate_email` (409)    |
| duplicate document         | `23505` on `employee_sensitive_org_document_key`               | `duplicate_document` (409) |
| bad input                  | `22xxx` / check violation `23514`                              | `invalid` (400)            |

### 1.2 Organization timezone

```sql
alter table public.organizations
  add column timezone text not null default 'America/Argentina/Buenos_Aires';
```

- BEFORE INSERT/UPDATE trigger `private.validate_org_timezone()` runs
  `perform now() at time zone new.timezone;` so an invalid zone raises.
- Column-level update grant: B1 grants `update` on the whole table to `authenticated` (owner/admin
  by policy); keep it. No UI to change it in B2.
- `private.org_today(org uuid) returns date` (stable, security definer):
  `select (now() at time zone o.timezone)::date from public.organizations o where o.id = org`.
  Grant execute to `authenticated, service_role`.

### 1.3 Enums

```sql
create type public.employee_stage as enum ('upcoming_hire','onboarding','active','offboarding','exited');
create type public.work_modality  as enum ('on_site','hybrid','remote');
create type public.contract_type  as enum ('employee','contractor','fixed_term','internship','other');
create type public.work_schedule  as enum ('full_time','part_time');
create type public.gender         as enum ('female','male','non_binary','prefer_not_to_say','other');
create type public.document_type  as enum ('dni','passport','other');
create type public.exit_type      as enum ('resignation','termination');
create type public.exit_status    as enum ('in_progress','completed','cancelled');
create type public.checklist_kind as enum ('onboarding','offboarding');
create type public.lifecycle_event_type as enum (
  'hired','onboarding_started','onboarding_completed','offboarding_started',
  'exit_cancelled','exit_completed','reactivated',
  'position_changed','department_changed','location_changed','manager_changed',
  'profile_updated','sensitive_updated'
);
```

### 1.4 Tables

Every table: `organization_id uuid not null references public.organizations(id) on delete cascade`,
`created_at`/`updated_at timestamptz not null default now()` (+ `private.set_updated_at` trigger
where rows are updatable), and `unique (organization_id, id)` on tables referenced by composite
FKs. `organization_id` is immutable: a BEFORE UPDATE trigger `private.forbid_org_change()`
raises `42501` if it changes (shared by all B2 tables).

**departments**

```sql
id uuid pk default gen_random_uuid(), organization_id,
name text not null check (length(trim(name)) between 1 and 100),
unique (organization_id, name), unique (organization_id, id)
```

**locations** (work location; `country` + `city` = today's `Employee.country` / `office`)

```sql
id uuid pk, organization_id,
country text not null check (length(trim(country)) between 1 and 100),
city text not null default '' check (length(city) <= 100),   -- '' = no office
unique (organization_id, country, city), unique (organization_id, id)
```

**employees** (directory data; readable by every people-reading module, see 1.5)

```sql
id uuid pk default gen_random_uuid(),
organization_id uuid not null,
file_number integer not null check (file_number > 0),         -- assigned by trigger
external_ref text check (length(external_ref) <= 64),         -- seed key, e.g. 'E-1042'
first_name text not null check (length(trim(first_name)) between 1 and 100),
last_name  text not null default '' check (length(last_name) <= 100),
full_name  text generated always as (trim(first_name || ' ' || last_name)) stored,
work_email extensions.citext check (work_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
position text check (length(position) <= 120),                -- null = '—'
department_id uuid not null,
location_id uuid,
manager_id uuid,
modality public.work_modality not null default 'remote',
contract_type public.contract_type,
work_schedule public.work_schedule,
gender public.gender,
gender_other text check (length(gender_other) <= 60),
birth_date date,
hire_date date not null,
exit_date date,
stage public.employee_stage not null,
created_by uuid references auth.users(id) on delete set null,
created_at, updated_at,
unique (organization_id, id),
constraint employees_org_file_number_key unique (organization_id, file_number),
constraint employees_org_external_ref_key unique (organization_id, external_ref),
constraint employees_org_work_email_key unique (organization_id, work_email),
foreign key (organization_id, department_id) references public.departments (organization_id, id),
foreign key (organization_id, location_id)  references public.locations (organization_id, id),
foreign key (organization_id, manager_id)   references public.employees (organization_id, id),
check (manager_id is null or manager_id <> id),
check ((stage in ('offboarding','exited')) = (exit_date is not null)),
check (exit_date is null or exit_date >= hire_date),
check (birth_date is null or birth_date < hire_date),
check ((gender = 'other') or gender_other is null)
```

Indexes: `(organization_id, stage)`, `(organization_id, department_id)`, `(organization_id, manager_id)`,
`(organization_id, hire_date)`.

File number: table `private.employee_file_counters (organization_id uuid pk references organizations on delete cascade, last_value integer not null default 0)`.
BEFORE INSERT trigger `private.assign_file_number()` (security definer):

- if caller is `service_role` (or no JWT) **and** `new.file_number is not null`: keep it and
  `insert ... on conflict (organization_id) do update set last_value = greatest(last_value, excluded.last_value)`;
- otherwise always overwrite: `insert into private.employee_file_counters values (new.organization_id, 1) on conflict (organization_id) do update set last_value = employee_file_counters.last_value + 1 returning last_value into new.file_number;`
  (the row lock serializes concurrent hires per org).
  Display format is TS only: `formatFileNumber(n) = "LG-" + String(n).padStart(4, "0")`.

**employee_personal** (contact/personal profile; 1:1)

```sql
employee_id uuid pk, organization_id,
foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
personal_email extensions.citext check (personal_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
phone text check (length(phone) <= 40),
nationality text check (length(nationality) <= 60),
residence_country text check (length(residence_country) <= 60),
has_children boolean not null default false,
children_count smallint check (children_count between 1 and 30),
native_language text check (native_language in ('es','en','pt','fr','de','it')),
secondary_languages text[] not null default '{}' check (secondary_languages <@ array['es','en','pt','fr','de','it']),
has_university boolean not null default false,
career text check (length(career) <= 120),
check (has_children or children_count is null),
check (has_university or career is null)
```

**employee_sensitive** (identifiers, bank, emergency; 1:1; health data is never stored)

```sql
employee_id uuid pk, organization_id, composite fk as above on delete cascade,
document_type public.document_type,
document_number text check (document_number ~ '^[A-Za-z0-9.-]{5,15}$'),
cuil text check (cuil ~ '^\d{2}-?\d{7,8}-?\d$'),
tax_id text check (length(tax_id) <= 30),                      -- non-AR tax ids
bank_name text check (length(bank_name) <= 80),
bank_account text check (bank_account ~ '^\d{22}$'),           -- CBU/CVU
bank_alias text check (bank_alias ~ '^[A-Za-z0-9.-]{6,20}$'),
emergency_contacts jsonb not null default '[]'
  check (jsonb_typeof(emergency_contacts) = 'array' and jsonb_array_length(emergency_contacts) <= 5),
  -- items: {"name": text, "relation": 'mother'|'father'|'partner'|'sibling'|'child'|'friend'|'other', "phone": text}
constraint employee_sensitive_org_document_key unique (organization_id, document_type, document_number)
```

Encryption at rest beyond Postgres/Supabase defaults is **deferred** (candidate: pgsodium/Vault
column encryption or app-level envelope encryption). Note it in `docs/AUTH.md` → "Limitaciones".

**exit_details** (one row per exit process)

```sql
id uuid pk, organization_id, employee_id uuid not null,
foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
exit_date date not null,
exit_type public.exit_type not null,
reason text not null check (length(trim(reason)) between 1 and 200),
rehire_eligible boolean,                                       -- null = not assessed
notes text check (length(notes) <= 2000),
status public.exit_status not null default 'in_progress',
cancelled_at timestamptz, completed_at timestamptz,
created_by uuid references auth.users(id) on delete set null, created_at, updated_at
```

Partial unique index `exit_details_one_open (employee_id) where status = 'in_progress'`.
"Current exit" of an employee = the row with `status <> 'cancelled'` and the latest `created_at`,
only meaningful when `employees.exit_date is not null`.

**employment_lifecycle_events** (append-only)

```sql
id bigint generated always as identity pk, organization_id, employee_id uuid not null,
foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
event_type public.lifecycle_event_type not null,
effective_date date not null,
from_stage public.employee_stage, to_stage public.employee_stage,
changes jsonb not null default '{}',   -- {"from": {...}, "to": {...}}; sensitive events: field names only
actor_user_id uuid,                    -- no FK, like audit_log; null = seed/system
created_at timestamptz not null default now()
```

Index `(organization_id, employee_id, created_at)`. Immutability trigger
`private.lifecycle_events_immutable()`: UPDATE always raises `42501`; DELETE raises unless the
organization no longer exists (allows org cascade, same trick as `ensure_owner_remains`);
TRUNCATE raises.

**employee_checklists** (decision: persisted, replaces `huma-onboarding-checklists` /
`huma-offboarding-checklists`)

```sql
organization_id, employee_id uuid not null, kind public.checklist_kind not null,
primary key (employee_id, kind),
composite fk to employees on delete cascade,
state jsonb not null check (jsonb_typeof(state) = 'object' and pg_column_size(state) <= 65536),
  -- {"phases": OnbPhase[], "hiddenStepIds": number[], "hiddenPhaseIds": string[]}
version integer not null default 1,
updated_by uuid references auth.users(id) on delete set null, created_at, updated_at
```

No row = the client uses `checklistFor(hire_date)` / `offboardingChecklistFor(exit_date)`.

**employee_drafts** (new-hire wizard drafts; jsonb to avoid NOT NULL fights)

```sql
id uuid pk, organization_id,
payload jsonb not null check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 32768),
created_by uuid references auth.users(id) on delete set null, created_at, updated_at
```

Payload = the wizard `Form` minus file blobs (`docs` keeps only `{name, category}`). Drafts get
**no** file number. Sensitive keys (`docType`, `docNumber`, `cuil`, `emergency`) are only stored
when the caller has `records:edit`; otherwise the server strips them before saving and before
returning.

**preboarding_links**

```sql
id uuid pk, organization_id, employee_id uuid not null, composite fk on delete cascade,
token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
expires_at timestamptz not null, revoked_at timestamptz,
created_by uuid references auth.users(id) on delete set null, created_at
```

Token: 32 random bytes base64url (reuse `generateInviteToken` / `hashInviteToken` from
`src/server/invitations/tokens.ts`), 14-day expiry, URL `/preboarding/<token>`. Issuing a new link
keeps older unexpired links valid; at most 5 active per employee (the RPC revokes the oldest).

**View `public.employee_roster`** (`with (security_invoker = true)` so base-table RLS applies):

```
id, organization_id, file_number, external_ref, first_name, last_name, full_name, work_email,
position, department_id, department_name, location_id, country, city,
manager_id, manager_name, modality, contract_type, work_schedule, gender, gender_other,
birth_date, hire_date, exit_date, stage,
personal_email            -- left join employee_personal: null when RLS hides it
exit_type, exit_reason, rehire_eligible, exit_status   -- lateral: current exit, only if exit_date not null
lifecycle text            -- 'upcoming' | 'active' | 'leaving' | 'exited', rule 1.6, using private.org_today
search_text text          -- lower(full_name || ' ' || coalesce(position,'') || ' ' || department_name || ' ' || coalesce(country,'') || ' ' || coalesce(city,'') || ' ' || coalesce(work_email::text,'') || ' ' || file_number)
```

`grant select on public.employee_roster to authenticated, service_role`.

### 1.5 Permissions per table

`private.can_view_people(org uuid) returns boolean` (stable, definer): owner/admin, or an active
membership with `module_permissions.access >= 'view'` for **any** of
`home, payroll, records, onboarding, offboarding, calendar, analytics, surveys, documents, templates`.

| Table                       | SELECT policy (`to authenticated`)                                                                                                                                                                                                                                                                                                              | Writes (RPC check)                                                                               |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| departments, locations      | `private.can_view_people(organization_id)`                                                                                                                                                                                                                                                                                                      | payroll:edit or records:edit (created by `hire_employee` / `update_employee` when a name is new) |
| employees, employee_roster  | `private.can_view_people(organization_id)`                                                                                                                                                                                                                                                                                                      | see RPC table 1.7                                                                                |
| employee_personal           | `can_access(org,'records','view') or can_access(org,'payroll','view') or can_access(org,'onboarding','view') or can_access(org,'offboarding','view')`                                                                                                                                                                                           | records:edit; payroll:edit at hire and at `start_offboarding` (personal email only)              |
| employee_sensitive          | `can_access(org,'records','edit')`                                                                                                                                                                                                                                                                                                              | records:edit                                                                                     |
| exit_details                | `can_access(org,'payroll','view') or can_access(org,'offboarding','view') or can_access(org,'analytics','view') or can_access(org,'records','view')`; column `notes` is not granted to `authenticated`                                                                                                                                          | payroll:edit or offboarding:edit                                                                 |
| employment_lifecycle_events | `can_access(org,'records','view') or can_access(org,'payroll','view')`                                                                                                                                                                                                                                                                          | RPCs only (no grant)                                                                             |
| employee_checklists         | `kind='onboarding' and can_access(org,'onboarding','view')` or `kind='offboarding' and can_access(org,'offboarding','view')`                                                                                                                                                                                                                    | same module, edit                                                                                |
| employee_drafts             | `can_access(org,'payroll','edit') or can_access(org,'records','edit')` (column grant excludes `payload`; read through the definer RPC `list_employee_drafts`, which strips `docType`/`docNumber`/`cuil`/`emergency` unless records:edit; `save_employee_draft` drops them for callers without records:edit and keeps the stored ones on update) | same                                                                                             |
| preboarding_links           | `can_access(org,'onboarding','edit') or can_access(org,'payroll','edit')`                                                                                                                                                                                                                                                                       | same                                                                                             |

Note: B1 says "solo admins hasta lanzar"; members/leaders without `module_permissions` rows see an
empty roster. That is intended.

### 1.6 Lifecycle rules

Stored `stage` is changed only by RPCs. The **displayed** lifecycle is derived (same rule in SQL
view and in TS `deriveLifecycle`, with a parity test):

```
if exit_date is not null:  exit_date > today ? 'leaving' ("En proceso de baja") : 'exited' ("Baja")
elif hire_date > today and stage <> 'active': 'upcoming' ("Próximo ingreso")
else: 'active' ("Activo")
```

This reproduces `payrollModel`: an offboarding person whose exit date has passed shows as
"Baja" even if nobody ran `complete_offboarding`. Lists:

- `active` = lifecycle in (active, leaving); `upcoming` = lifecycle upcoming and stage <> onboarding;
  `leaving` = exit_date not null; `historical` = lifecycle <> upcoming.
- Onboarding list = stage = onboarding or lifecycle = upcoming.
- Offboarding list = lifecycle = leaving or stage = offboarding.

Transitions (all RPCs check `p_org`, permission, then stage; otherwise `invalid_transition`):

| RPC                    | Allowed from                                    | Effect                                                                                                                    | Event(s)                                                                |
| ---------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `hire_employee`        | —                                               | stage = `onboarding` if `p_start_onboarding`, else `upcoming_hire` if hire_date > org_today, else `active`                | `hired` (+ `onboarding_started`)                                        |
| `start_onboarding`     | upcoming_hire, active, exited, offboarding      | stage onboarding; exit_date null; open exit → `cancelled`; if from exited the last completed exit stays completed         | `onboarding_started` (+ `exit_cancelled` / `reactivated` as applicable) |
| `complete_onboarding`  | onboarding                                      | stage active                                                                                                              | `onboarding_completed`                                                  |
| `start_offboarding`    | upcoming_hire, onboarding, active               | requires exit_date >= hire_date; stage offboarding; exit_date set; insert exit_details in_progress; upsert personal_email | `offboarding_started`                                                   |
| `cancel_exit`          | offboarding                                     | stage active; exit_date null; open exit → cancelled                                                                       | `exit_cancelled`                                                        |
| `complete_offboarding` | offboarding with exit_date <= org_today         | stage exited; exit → completed                                                                                            | `exit_completed`                                                        |
| `reactivate_employee`  | exited, offboarding with exit_date <= org_today | open exit → completed (if any); stage active; exit_date null; hire_date unchanged                                         | `reactivated`                                                           |

`complete_onboarding` and `complete_offboarding` exist in B2 but wiring them into the UI is
optional for P1 (it fixes known bugs "onboarding never finishes"; do it only if trivial).

### 1.7 RPC list

All `public`, `security definer`, `set search_path = ''`, execute to `authenticated` only,
`p_ip inet default null` last. Return `void` unless noted.

| Function                                                                                                                                                                  | Permission                                                                  | Notes                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hire_employee(p_org, p_employee jsonb, p_personal jsonb, p_sensitive jsonb, p_start_onboarding boolean, p_draft_id uuid, p_ip) returns table (id uuid, file_number int)` | payroll:edit or records:edit; non-empty `p_sensitive` requires records:edit | `p_employee.departmentName` / `country`+`city` resolved or created; deletes the draft when given; audit `employee.hired`                                                                                                                                                                                              |
| `start_onboarding(p_org, p_employee uuid, p_ip)`                                                                                                                          | payroll:edit or onboarding:edit                                             | audit `employee.onboarding_started`                                                                                                                                                                                                                                                                                   |
| `complete_onboarding(p_org, p_employee, p_ip)`                                                                                                                            | onboarding:edit                                                             |                                                                                                                                                                                                                                                                                                                       |
| `start_offboarding(p_org, p_employee, p_exit_date date, p_exit_type exit_type, p_reason text, p_rehire_eligible boolean, p_personal_email text, p_notes text, p_ip)`      | payroll:edit or offboarding:edit                                            |                                                                                                                                                                                                                                                                                                                       |
| `cancel_exit(p_org, p_employee, p_ip)`                                                                                                                                    | payroll:edit or offboarding:edit                                            |                                                                                                                                                                                                                                                                                                                       |
| `complete_offboarding(p_org, p_employee, p_ip)`                                                                                                                           | offboarding:edit                                                            |                                                                                                                                                                                                                                                                                                                       |
| `reactivate_employee(p_org, p_employee, p_ip)`                                                                                                                            | payroll:edit                                                                |                                                                                                                                                                                                                                                                                                                       |
| `update_employee(p_org, p_employee, p_patch jsonb, p_ip)`                                                                                                                 | records:edit or payroll:edit                                                | patchable: first_name, last_name, work_email, position, departmentName, country/city, manager_id, modality, contract_type, work_schedule, gender, gender_other, birth_date, hire_date (only while stage in upcoming_hire/onboarding). One event per changed group (`position_changed`, …; others → `profile_updated`) |
| `update_employee_personal(p_org, p_employee, p_patch jsonb, p_ip)`                                                                                                        | records:edit                                                                | event `profile_updated` with field names                                                                                                                                                                                                                                                                              |
| `update_employee_sensitive(p_org, p_employee, p_patch jsonb, p_ip)`                                                                                                       | records:edit                                                                | event `sensitive_updated`, `changes` = field names only, never values; audit metadata likewise                                                                                                                                                                                                                        |
| `save_employee_draft(p_org, p_id uuid, p_payload jsonb) returns uuid`                                                                                                     | payroll:edit or records:edit                                                | insert when `p_id` null                                                                                                                                                                                                                                                                                               |
| `delete_employee_draft(p_org, p_id uuid)`                                                                                                                                 | payroll:edit or records:edit                                                | the only hard delete in B2                                                                                                                                                                                                                                                                                            |
| `save_employee_checklist(p_org, p_employee, p_kind checklist_kind, p_state jsonb, p_expected_version int) returns int`                                                    | `<kind>:edit`                                                               | upsert; when the row exists and `version <> p_expected_version` → `stale_version`; returns new version. No event; no audit (high frequency)                                                                                                                                                                           |
| `issue_preboarding_link(p_org, p_employee, p_token_hash text, p_expires_at timestamptz, p_ip) returns uuid`                                                               | onboarding:edit or payroll:edit                                             | revokes beyond 5 active; audit `preboarding_link.issued`                                                                                                                                                                                                                                                              |

`start_onboarding` also requires the permission of the transition it implies: from `offboarding`
(cancels the open exit) payroll:edit or offboarding:edit, as `cancel_exit`; from `exited`
(reactivation) payroll:edit, as `reactivate_employee`. `organizations.timezone` must be a named
zone of `pg_timezone_names` (POSIX specs such as `XYZ-167` are rejected). `employees.file_number`
cannot change once assigned (trigger, for every role). `employment_lifecycle_events` has no UPDATE
grant for any role (service_role: select, insert).

Audit action names: `employee.hired`, `employee.onboarding_started`, `employee.onboarding_completed`,
`employee.offboarding_started`, `employee.exit_cancelled`, `employee.exit_completed`,
`employee.reactivated`, `employee.updated`, `employee_personal.updated`,
`employee_sensitive.updated`, `employee_sensitive.viewed`, `employee_draft.saved`,
`employee_draft.deleted`, `preboarding_link.issued`, `employees.seeded`.

### 1.8 pgTAP tests (P0)

- `07_people_rls.test.sql`: anon has no access to any B2 table/view/RPC; tenant isolation
  (org A member reads 0 rows of org B through tables and the view); `can_view_people` matrix;
  `employee_personal` / `employee_sensitive` / checklists visibility per module level;
  `authenticated` cannot insert/update/delete any B2 table directly.
- `08_people_rpcs.test.sql`: every RPC denies without the module permission and with a foreign
  `p_org`; transitions table 1.6 (allowed and `invalid_transition`); file numbers sequential per
  org and independent across orgs; `organization_id` immutable; duplicate email/document raise
  `23505` with the named constraints; audit row and lifecycle event written in the same tx.
- `09_people_events.test.sql`: events UPDATE/DELETE/TRUNCATE rejected (also for service_role);
  org delete cascades; `org_today` honors timezone; invalid timezone rejected; view `lifecycle`
  matches rule 1.6 for the boundary cases (exit today, hire today, hire tomorrow with stage active).

---

## 2. Server API

### 2.1 Files

- `src/server/people/context.ts`: `PeopleError` (like `InvitationError`, codes
  `unauthenticated 401, forbidden 403, not_found 404, invalid 400, invalid_transition 409,
stale_version 409, duplicate_email 409, duplicate_document 409, failed 500`) and
  `requireModule(session: Session, modules: AppModule[] | "member", level: 'view' | 'edit'): Promise<PeopleContext>`.
  It takes `context.session` injected by `authMiddleware` and never calls `getSession()` /
  `requireSession()` again (that would refresh and rotate cookies twice per request).
  `PeopleContext = { db (createUserClient), userId, orgId, role, timezone, ip, access: Record<AppModule, AccessLevel> }`.
  Resolution: active membership of `session.activeOrganizationId` (none → `forbidden`);
  `"member"` passes for any active membership; owner/admin → `edit` everywhere; otherwise
  one query `module_permissions.select('module, access').eq('membership_id', membership.id)`
  through the user client. Passes if **any** listed module meets `level`. `ip` from
  `getRequestIP({ xForwardedFor: true })` filtered like `src/server/auth/audit.ts`.
- `src/server/people/service.ts`: one function per server function; maps PostgREST/RPC errors to
  `PeopleError` with `mapDbError(error)` (table 1.1).
- `src/server/people/roster.ts`: `fetchAllRoster(db)` loops `.range(from, from + 999)` ordered by
  `file_number` until a page returns < 1000 rows (`max_rows` is 1000), hard cap 20 000.
- `src/lib/people.functions.ts`: `createServerFn` definitions, zod `inputValidator`, `.middleware([authMiddleware])`,
  server modules loaded with dynamic `import()` inside handlers (same as `invitations.functions.ts`).
- `src/server/auth/session.ts` + `src/lib/auth.functions.ts`: add `organizationTimezone` to
  `SessionMembership` and `ClientSession.memberships[]` (select `organizations(name, slug, timezone)`).

### 2.2 Server functions

`Rows` are camelCase DTOs defined in `src/lib/people/types.ts` (`RosterRow`, `EmployeeDetail`,
`DraftRow`, `ChecklistRow`, `OrgCatalog`). Enum values in DTOs are the **English DB values**;
Spanish only appears after `src/lib/people/mapping.ts`.

Format: `name` (method; guard) — input → output. Inputs are zod schemas; `isoDate` =
`/^\d{4}-\d{2}-\d{2}$/` plus a real-date refine. "Member" means any active membership of the
active org (RLS decides what rows come back).

- `listRosterFn` (GET; member) — none → `{ rows: RosterRow[], timezone: string }`. Never 403 for
  a member: a member without people-reading permissions gets `rows: []` from RLS, so the
  dashboard loader never fails.
- `listPayrollPageFn` (GET; payroll:view) — input:

  ```ts
  {
    tab: "current" | "upcoming" | "exits" | "history",
    q: string, // max 100, default ""
    filters: {
      departmentName?: string; position?: string; country?: string; reason?: string; // max 120
      modality?: WorkModality;
      lifecycle?: "active" | "leaving" | "exited" | "upcoming";
      exitType?: ExitType;
    },
    sort: {
      key: "name" | "position" | "department" | "country" | "hireDate" | "exitDate" | "tenure" | "fileNumber";
      asc: boolean;
    },
    page: number,     // int >= 1
    pageSize: number, // int 1..100, default 10
  }
  ```

  → `{ rows: RosterRow[], total: number, page: number, pageSize: number }`.

- `exportPayrollFn` (GET; payroll:view) — same input without `page`/`pageSize` →
  `{ rows: RosterRow[] }` (cap 10 000).
- `getMyAccessFn` (GET; member) — none → `{ access: Record<AppModule, AccessLevel> }`.
- `getOrgCatalogFn` (GET; member) — none →
  `{ departments: { id, name }[], locations: { id, country, city }[], positions: string[] }`.
- `getEmployeeDetailFn` (GET; records:view or payroll:view) — `{ employeeId: uuid }` →
  `{ employee: RosterRow; personal: EmployeePersonal | null; sensitive: EmployeeSensitive | null; canEditSensitive: boolean; events: LifecycleEvent[] }`.
  A non-null `sensitive` writes audit `employee_sensitive.viewed` (TS `writeAudit`, non-blocking).
- `previewNextFileNumberFn` (GET; payroll:edit or records:edit) — none → `{ fileNumber: string }`
  (counter + 1, not reserved).
- `hireEmployeeFn` (POST; payroll:edit or records:edit) — `HireInput` (below) →
  `{ id: string; fileNumber: string; stage: EmployeeStage }`.
- `startOnboardingFn` (POST; payroll:edit or onboarding:edit) — `{ employeeId }` → `{ ok: true }`.
- `completeOnboardingFn` (POST; onboarding:edit) — `{ employeeId }` → `{ ok: true }`.
- `startOffboardingFn` (POST; payroll:edit or offboarding:edit) —
  `{ employeeId; exitDate: isoDate; exitType: ExitType; reason: string /* 1..200 */; rehireEligible: boolean | null; personalEmail: string /* email or "" */; notes?: string /* max 2000 */ }`
  → `{ ok: true }`.
- `cancelExitFn` (POST; payroll:edit or offboarding:edit) — `{ employeeId }` → `{ ok: true }`.
- `completeOffboardingFn` (POST; offboarding:edit) — `{ employeeId }` → `{ ok: true }`.
- `reactivateEmployeeFn` (POST; payroll:edit) — `{ employeeId }` → `{ ok: true }`.
- `updateEmployeeFn` (POST; records:edit or payroll:edit) — `{ employeeId; patch: EmployeePatch }` → `{ ok: true }`.
- `updateEmployeePersonalFn` (POST; records:edit) — `{ employeeId; patch: PersonalPatch }` → `{ ok: true }`.
- `updateEmployeeSensitiveFn` (POST; records:edit) — `{ employeeId; patch: SensitivePatch }` → `{ ok: true }`.
- `listDraftsFn` (GET; payroll:edit or records:edit) — none → `{ drafts: DraftRow[] }`.
- `saveDraftFn` (POST; payroll:edit or records:edit) — `{ id?: string; payload: DraftPayload }` → `{ id: string }`.
- `deleteDraftFn` (POST; payroll:edit or records:edit) — `{ id: string }` → `{ ok: true }`.
- `getChecklistFn` (GET; `<kind>`:view) — `{ employeeId; kind: ChecklistKind }` →
  `{ state: ChecklistState | null; version: number }` (version 0 when no row).
- `listChecklistsFn` (GET; `<kind>`:view) — `{ kind }` →
  `{ items: { employeeId; state; version }[] }` (progress cards need every person).
- `saveChecklistFn` (POST; `<kind>`:edit) —
  `{ employeeId; kind; state: ChecklistState; expectedVersion: number /* int >= 0 */ }` → `{ version: number }`.
- `issuePreboardingLinkFn` (POST; onboarding:edit or payroll:edit) — `{ employeeId }` →
  `{ token: string; url: string; expiresAt: string }` (token generated and hashed server-side).
- `resolvePreboardingTokenFn` (GET; **public**, no `authMiddleware`) — `{ token: string /* 20..100 */ }`
  → `{ employeeId: string; firstName: string; fullName: string } | null`. Uses
  `createAdminClient()`, hashes the token, requires not revoked and not expired, returns nothing
  else. Rate limiting is deferred (note it in `docs/AUTH.md`).

`HireInput` (zod, mirrors `AddedPerson` with DB vocabulary):

```ts
{
  draftId?: uuid,
  employee: { firstName: 1..100, lastName: 0..100, workEmail: email, position: 1..120,
    departmentName: 1..100, country?: string, city?: string, managerId?: uuid,
    modality: work_modality, contractType: contract_type, workSchedule: work_schedule,
    gender?: gender, genderOther?: 1..60, birthDate?: isoDate, hireDate: isoDate },
  personal: { personalEmail?: email, phone?: max 40, nationality?, residenceCountry?,
    hasChildren: boolean, childrenCount?: 1..30, nativeLanguage?: lang, secondaryLanguages: lang[],
    hasUniversity: boolean, career?: max 120 },
  // omitted when the caller lacks records:edit
  sensitive?: { documentType: document_type, documentNumber: /^[A-Za-z0-9.-]{5,15}$/,
    cuil?: /^\d{2}-?\d{7,8}-?\d$/, emergencyContacts: { name, relation, phone }[] max 5 },
  startOnboarding: boolean,
}
```

Payroll-only editors (payroll:edit without records:edit): `useModuleAccess()` (3.2) tells the
wizard; it hides document type/number, CUIL and emergency contacts, does not require them, and
sends no `sensitive`. A records editor completes them later from Records. If `sensitive` is sent
without records:edit the server returns `forbidden`.

The wizard's own validations (age >= 16, no future birthday) stay client-side and are repeated
in zod (`refine`). Duplicate email / document checks move to the DB constraints; the wizard
shows the existing i18n errors (`newHire.errors.duplicateEmail` / `duplicateDoc`) when the
server returns `duplicate_email` / `duplicate_document`.

Payroll page semantics (`listPayrollPageFn`): base set per tab = rule 1.6 lists (`current` →
active, `upcoming`, `exits` → leaving, `history` → historical) on `employee_roster`; `q` →
`search_text ilike '%' || lower(q) || '%'` (escape `%`/`_`); filters are equality; `tenure` sorts
by `coalesce(exit_date, today) - hire_date`; secondary sort `file_number`. Use
`.select('*', { count: 'exact' }).range(...)`.

---

## 3. Client data layer

`@tanstack/react-query` is already a dependency (installed 5.100.1) and a `QueryClient` is
already created per request in `src/router.tsx` and provided in `src/routes/__root.tsx`. **Do not
create another one.** P0 adds `@tanstack/react-router-ssr-query@^1.167.3` (checked with
`npm view`: peers `@tanstack/react-router >=1.170.33`, `@tanstack/react-query` and
`@tanstack/query-core >=5.102.0`), so P0 also bumps `@tanstack/react-query` to `^5.108` (keep the
`dedupe` entry in `vite.config.ts`) and calls `setupRouterSsrQueryIntegration({ router, queryClient })`
in `getRouter`, so data loaded during SSR is dehydrated into the client cache. If the integration
cannot be made to work, do not switch the dashboard to client-only rendering; stop and report. Default options:
`staleTime: 30_000`, `refetchOnWindowFocus: true`, `retry: 1` (no retry on 401/403/404/409).

### 3.1 Files (all P0)

- `src/lib/people/types.ts`: DTOs + `LifecycleStage` (moved from people-store, same union).
- `src/lib/people/mapping.ts`: enum ↔ Spanish value tables (3.3) and `formatFileNumber`.
- `src/lib/people/model.ts`: `deriveLifecycle(row, today)`, `toPayrollPerson(row, today)`,
  `buildPayrollModel(people, today)` (pure; same return shape as `payrollModel`), `activeOn`
  re-exported from here.
- `src/lib/people/queries.ts`: query keys + `queryOptions` factories.
- `src/lib/people/hooks.ts`: hooks in 3.2.
- `src/lib/people/actions.ts`: `usePeopleActions()` (3.4).
- `src/lib/people/exit-type.ts`: `inferExitType(reason): 'resignation' | 'termination'` (the
  regex `/desempeño|reestructuraci|fin de|despido/i` moved out of payroll-model).
- `src/lib/people/demo-rows.ts`: pure builder of the demo roster used by seed and tests (4).
- `src/lib/org-today.ts`, `src/lib/notification-store.ts`, `src/lib/legacy-storage.ts` (6).

Query keys (always scoped by org): `['people', orgId, 'roster']`, `['people', orgId, 'payroll-page', input]`,
`['people', orgId, 'catalog']`, `['people', orgId, 'employee', employeeId]`, `['people', orgId, 'drafts']`,
`['people', orgId, 'checklists', kind]`, `['people', orgId, 'checklist', kind, employeeId]`.

### 3.2 Hooks (same shape consumers use today)

`PayrollPerson` keeps every existing field and value vocabulary, with these changes:

```ts
export type PayrollPerson = Employee & {
  // Employee from sample-data, unchanged
  // id is now the employee uuid (was "E-1042" / "LG-0011" / "X-901")
  fileNumber: string; // "LG-0001"
  stage: LifecycleStage; // replaces store.overrides[...] lookups
  departmentId: string;
  managerId: string | null;
  personalEmail: string;
  exitDate: string;
  reason: string;
  exitType: string;
  rehireable: boolean | null;
  lifecycle: "Activo" | "En proceso de baja" | "Baja" | "Próximo ingreso";
};
```

`toPayrollPerson` fills: `name = full_name`, `role = position ?? "—"`, `dept = department_name`,
`country = country ?? "—"`, `office = city || "—"`, `joined = hire_date`, `birthday = birth_date ?? ""`,
`lead = manager_name ?? "—"`, `email = work_email ?? ""`, `gender` per 3.3,
`status = lifecycle === "Baja" ? "Baja" : stage === "onboarding" ? "Onboarding" : "Activo"`,
`personalEmail = personal_email ?? ""`, `exitDate = exit_date ?? ""`, `reason = exit_reason ?? ""`,
`exitType = exit_type ? label : "—"`, `rehireable = rehire_eligible`.

| Hook                      | Returns                                                                                                                                                                             | Replaces                                                                                           |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `useOrgToday()`           | `string` (YYYY-MM-DD in org tz)                                                                                                                                                     | every `new Date().toLocaleDateString("sv-SE")` / `toISOString().slice(0,10)` used as "today"       |
| `usePayrollModel()`       | `ReturnType<typeof buildPayrollModel> & { today: string }`: rows from `useSuspenseQuery(rosterQuery)`, `today` from `useOrgToday()` (client clock, org tz); lifecycle derived in TS | `const store = usePeopleStore(); const model = useMemo(() => payrollModel(store, today), [store])` |
| `usePayrollPage(input)`   | `useQuery` result of `listPayrollPageFn` with `placeholderData: keepPreviousData`                                                                                                   | client-side filter/sort/slice in payroll                                                           |
| `useOrgCatalog()`         | `{ departments, locations, positions }`                                                                                                                                             | wizard's `areas`/`roles` derived from `active`                                                     |
| `useEmployeeDetail(id)`   | `{ data, isLoading }` of `getEmployeeDetailFn`                                                                                                                                      | `people.addedPeople.find(...)` in records detail                                                   |
| `useEmployeeDrafts()`     | `{ drafts: Draft[] }` where `Draft` is the wizard Form shape + `id`                                                                                                                 | `store.addedPeople.filter(p => p.draft)`                                                           |
| `useChecklists(kind)`     | `Record<employeeId, { state, version }>`                                                                                                                                            | `huma-*-checklists` localStorage maps                                                              |
| `useChecklistSaver(kind)` | `(employeeId, state, expectedVersion) => Promise<number>`; debounced 600 ms by caller; on `stale_version` refetch and toast                                                         | `persistChecklist`                                                                                 |
| `useNotifications()`      | `Notification[]` (same type)                                                                                                                                                        | `store.notifications`                                                                              |
| `useModuleAccess()`       | `Record<AppModule, AccessLevel>` from `getMyAccessFn` (GET; member; same resolution as `requireModule`), loaded in the dashboard loader                                             | nothing today (UI permission hints)                                                                |
| `usePeopleActions()`      | 3.4                                                                                                                                                                                 | `peopleStore.*`                                                                                    |

Single "today" for the model: `RosterRow` carries no `lifecycle` and no `today`; the client
always derives lifecycle with `deriveLifecycle(row, useOrgToday())`. The SQL `lifecycle` column
of the view is only used server-side to pick tab rows and filter in `listPayrollPageFn` (the
server uses `private.org_today`, which equals the client value except across midnight; the next
refetch fixes it).

Transition for P0: until P2 the legacy `payrollModel(state, today)` must keep compiling with the
new `PayrollPerson` fields. It fills `fileNumber = p.id`, `departmentId = ""`, `managerId = null`
and `stage = state.overrides[p.id] ?? state.overrides[p.name] ??` the stage implied by its
lifecycle (`Baja` exited, `En proceso de baja` offboarding, `Próximo ingreso` upcoming_hire,
else active).

Loading: `src/routes/dashboard.tsx` gets a `loader` that `await context.queryClient.ensureQueryData(rosterQueryOptions(orgId))`
(`orgId` from the `beforeLoad` session). Hooks use `useSuspenseQuery`, so consumers stay
synchronous. Mutations call `queryClient.invalidateQueries({ queryKey: ['people', orgId] })`.

### 3.3 Value mapping (DB ↔ what consumers compare today)

| DB                                                                              | UI value (stays Spanish in data/filters)                                                                                                            |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| lifecycle `active` / `leaving` / `exited` / `upcoming`                          | `Activo` / `En proceso de baja` / `Baja` / `Próximo ingreso`                                                                                        |
| modality `on_site` / `hybrid` / `remote`                                        | `Presencial` / `Híbrido` / `Remoto`                                                                                                                 |
| exit_type `resignation` / `termination`                                         | `Renuncia` / `Desvinculación`                                                                                                                       |
| contract_type `employee` / `contractor` / `fixed_term` / `internship` / `other` | `Relación de dependencia` / `Monotributo – Contractor` / `Plazo fijo` / `Pasantía` / `Otro`                                                         |
| work_schedule `full_time` / `part_time`                                         | `Full time` / `Part time`                                                                                                                           |
| document_type `dni` / `passport` / `other`                                      | `DNI` / `Pasaporte` / `Otro`                                                                                                                        |
| gender → `Employee.gender`                                                      | `female`→`Mujer`, `male`→`Hombre`, `non_binary`→`No binario`, others → `undefined`                                                                  |
| gender ↔ wizard                                                                 | `Femenino`↔`female`, `Masculino`↔`male`, `No binario`↔`non_binary`, `Prefiero no decirlo`↔`prefer_not_to_say`, `Otro`+text ↔ `other`+`gender_other` |
| emergency relation                                                              | `Madre` mother, `Padre` father, `Pareja` partner, `Hermano/a` sibling, `Hijo/a` child, `Amigo/a` friend, `Otro` other                               |
| language codes `es en pt fr de it`                                              | `Español Inglés Portugués Francés Alemán Italiano`                                                                                                  |

Free text stays as entered (department names, positions, countries, cities, exit reasons).
Every mapping is a `Record` in `mapping.ts` with a round-trip unit test.

### 3.4 peopleStore → server mapping

`usePeopleActions()` returns async functions. Each one: calls the server fn, on success
invalidates `['people', orgId]`, pushes the **same** notification as today (same i18n keys) via
`notification-store`, and resolves; on failure it rejects with `PeopleError` code and the caller
shows `t('people.errors.<code>')`. Callers must `await` before showing success toasts / navigating.
`person.id` is the employee uuid everywhere.

| Today                                                                                   | B2                                                                                                                                                         |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `peopleStore.startOnboarding({id,name})`                                                | `actions.startOnboarding({id,name})` → `startOnboardingFn`                                                                                                 |
| `peopleStore.startOffboarding(person, exitDate, details)`                               | `actions.startOffboarding(person, { exitDate, exitType, reason, rehireEligible, personalEmail })` → `startOffboardingFn` (UI `"Renuncia"` → `resignation`) |
| `peopleStore.cancelExit(person)`                                                        | `actions.cancelExit(person)` → `cancelExitFn`                                                                                                              |
| `peopleStore.reactivateToPayroll(person)`                                               | `actions.reactivateToPayroll(person)` → `reactivateEmployeeFn`                                                                                             |
| `peopleStore.nextFileNumber()`                                                          | `previewNextFileNumberFn` (display only); the real number comes from `hireEmployeeFn`                                                                      |
| `peopleStore.addPerson(p)` with `draft: true`                                           | `actions.saveDraft(form, draftId?)` → `saveDraftFn`                                                                                                        |
| `peopleStore.addPerson(p)` with `draft: false` (+ `startOnboarding` call after it)      | `actions.hire(input)` → `hireEmployeeFn` with `startOnboarding` flag (one call, no second `startOnboarding`)                                               |
| `peopleStore.removeDraft(id)`                                                           | `actions.removeDraft(id)` → `deleteDraftFn`                                                                                                                |
| `peopleStore.preboardingLink(person)` (sync, returns token)                             | `await actions.preboardingLink(person)` → `issuePreboardingLinkFn`, returns `{ url }`                                                                      |
| `peopleStore.notifySigned(recipient, doc)`                                              | `notify.signed(recipient, doc)` in `notification-store` (client-only)                                                                                      |
| `peopleStore.markAllRead / markRead / clearNotifications`                               | same names in `notification-store`                                                                                                                         |
| `store.overrides[p.id] ?? store.overrides[p.name]`                                      | `p.stage`                                                                                                                                                  |
| `store.startedOffboarding.includes(p.name)`                                             | `p.stage === "offboarding"`                                                                                                                                |
| `store.exitDates / exitDetails / cancelledExits / reactivated`                          | gone; data is on the row                                                                                                                                   |
| `store.addedPeople.find(p => p.id === fileNumber)` (records detail)                     | `useEmployeeDetail(employeeId)`                                                                                                                            |
| `store.preboardingLinks[token]` / `addedPeople.find(p => p.preboardingToken === token)` | `resolvePreboardingTokenFn({ token })`                                                                                                                     |

### 3.5 What still-client-side stores key on

| Store                                                                | Key after B2                                                                                                                                                                                                                                                                                                                                                         |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `record-store` docs (`huma-legajo-docs`, `huma-preboarding-uploads`) | new docs: `personId = employee uuid`. Records shows a doc when `doc.personId === p.id`, or, only for the ten preset numbers `LG-0001`…`LG-0010` (same people before and after the seed), when `doc.personId === p.fileNumber`. Legacy docs of old wizard hires (`LG-0011`+) are not shown, since those numbers now belong to other people. Name matching is dropped. |
| `huma-legajo-folders`                                                | keyed by employee uuid; legacy keys read as fallback only for `LG-0001`…`LG-0010`                                                                                                                                                                                                                                                                                    |
| Documents recipients (`huma-documents`)                              | stays name-keyed until B3; recipient picker reads `usePayrollModel().active` instead of `sample-data.employees`                                                                                                                                                                                                                                                      |
| Calendar custom events `person`                                      | name, unchanged (B5)                                                                                                                                                                                                                                                                                                                                                 |
| Records `?person=` search param                                      | new links pass the employee uuid; the route still accepts a file number or a name for old links                                                                                                                                                                                                                                                                      |

---

## 4. Seed: `scripts/seed-demo.ts`

`package.json`: `"admin:seed-demo": "bun scripts/seed-demo.ts"`. Usage:
`bun run admin:seed-demo -- --slug <org> [--dry-run]`. Same env loading as
`scripts/bootstrap-org.ts` (`SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `.dev.vars`; extract the
helper to `scripts/env.ts` and use it in both). Never prints keys.

Inputs: `src/lib/people/demo-rows.ts` → `buildDemoRows(): DemoRow[]`. It imports **only**
`demo-people.ts` (people seeds, split out of `sample-data.ts` in P2 so they never reach the client
bundle), `demo-roster.ts`, `people/exit-type.ts` and `people/mapping.ts` (no i18n, no React).
`DemoRow = { externalRef, firstName, lastName, position|null, departmentName, country|null, city|null,
modality, gender|null, birthDate|null, hireDate, workEmail|null, personalEmail|null, leadName|null,
stage, exitDate|null, exit: { exitType, reason, status } | null, fileNumber|null }`, built like
`payrollModel` builds its seeds today:

- `employees` + `demoEmployees` → stage `active` (Sofía Almeida `status: "Onboarding"` → `active`, as the model ignores `status`).
- `upcomingHires` → stage `upcoming_hire` (hire dates relative to the run date).
- `exits` + `demoExits` → stage `exited`, exit `completed`, `exitType` from `demoExitExtras[id].type` or `inferExitType(reason)`; position/email/personal email/country/office/birthday/modality/gender from `exitExtras` / `demoExitExtras`.
- `demoLeaving` ids → stage `offboarding`, `exit_date` = its date, exit `in_progress`.
- names split on the first space: first token = first name, rest = last name.
- file numbers: the ten `personnelRecords` (`LG-0001`…`LG-0010`) are matched by name to `E-1042`…`E-1051` and keep 1…10; everyone else gets `null` (assigned in order below).

Algorithm (secret-key client, batches of 200):

1. Resolve the org by slug; exit 1 if missing (the seed never creates orgs).
2. Upsert departments `(organization_id, name)` and locations `(organization_id, country, city)` with `onConflict ... ignoreDuplicates`.
3. Read existing `external_ref`s of the org. Employees already present are **not updated** (relative dates are frozen at the first run; there is no `--reset`; to reseed, delete the org).
4. File numbers for new rows: keep the preset 1…10 when free; otherwise and for the rest, `max(existing file_number) + 1…` in the order employees, demoEmployees, upcomingHires, exits, demoExits. The trigger bumps the counter.
5. Duplicate work emails (within the batch or against the org) → `work_email = null` and a warning line.
6. Insert missing `employees`. Then every child step works on **all** org employees whose `external_ref` is in the demo set and fills only what is missing, so a run that died halfway is completed by the next one: `employee_personal` (`onConflict: employee_id`, `ignoreDuplicates`); `exit_details` when the row has an exit and the employee has no `exit_details`; lifecycle events, each only when no event of that type exists yet for the employee: `hired` (effective = hire date), plus `offboarding_started` / `exit_completed` where applicable, `actor_user_id = null`, `changes = {"source":"seed"}`.
7. Managers: for those employees with `manager_id is null`, `manager_id` = the org employee whose `full_name` equals `leadName` when exactly one matches; missing ("Florencia Méndez", "—") or ambiguous → `null`, so the lead shows "—".
8. One audit row via `private.write_audit` is not reachable from the Data API; insert into `audit_log` with the admin client (`action = 'employees.seeded'`, metadata `{ inserted, skipped, warnings }`).
9. Print `inserted N, skipped M, warnings K`.

`--dry-run` prints the counts without writing. Seed coverage in vitest: `demo-rows.test.ts`
(329 rows, unique external refs, ten preset file numbers, stage counts).

---

## 5. Module ownership plan

### 5.1 P0 Foundation owns (frozen for P1)

- `supabase/migrations/20261205000000_people.sql`, `supabase/tests/database/07_*`, `08_*`, `09_*`
- `src/server/people/*`, `src/lib/people.functions.ts`, `src/lib/people/*`, `src/lib/org-today.ts`,
  `src/lib/notification-store.ts`, `src/lib/legacy-storage.ts`
- `src/server/auth/session.ts`, `src/lib/auth.functions.ts` (timezone), `src/router.tsx`, `src/routes/dashboard.tsx` (loaders), `src/components/dashboard-shell.tsx` (`setNotificationScope(orgId)`; P2 adds the legacy cleanup call there)
- `src/lib/payroll-model.ts` (re-export `PayrollPerson`, `activeOn`, `isoDate` from `people/model.ts`; keep legacy `payrollModel(state, today)` until P2), `src/lib/people-store.ts` (keep until P2; move `LifecycleStage`, `Notification` types out)
- `src/lib/analytics-model.ts`, `src/lib/survey-results.ts`, `src/lib/weekly-news.ts`, `src/lib/people-events.ts` (type-only adjustments if needed)
- Tests: `src/lib/analytics-model.test.ts`, `src/lib/survey-results.test.ts`, `src/lib/weekly-news.test.ts`, `src/lib/payroll-model.test.ts` → rewritten on `buildPayrollModel(buildDemoRows()→rows, today)` via a fixture `src/lib/people/test-fixtures.ts` (`demoRoster(today, overrides?: Partial<Record<externalRef, { stage, exitDate, exit }>>)`), plus `people/model.test.ts` (rule 1.6, parity cases), `people/mapping.test.ts`, `people/demo-rows.test.ts`, `org-today.test.ts`
- `src/locales/{es,en}/people.ts` (new namespace: `people.errors.*`, loading/empty states) registered in `src/locales/index.ts`
- `scripts/seed-demo.ts`, `scripts/env.ts`, `scripts/bootstrap-org.ts` (env helper only), `package.json`, `docs/AUTH.md` (limitations)
- `src/lib/sample-data.ts`, `src/lib/demo-roster.ts`: read-only for everyone (seed source + static content).

### 5.2 P1 groups

Each group: replace `usePeopleStore`/`payrollModel`/`peopleStore` with the hooks of section 3,
replace local "today" with `useOrgToday()`, add i18n keys only in its own namespace files, keep
Spanish on screen identical, run all checks.

| Group                           | Files (exclusive)                                                                                                                                                                                                                                                                                          | Notes                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Payroll                         | `src/routes/dashboard.payroll.tsx`, `src/locales/{es,en}/payroll.ts`                                                                                                                                                                                                                                       | table via `usePayrollPage`; tab counts/KPIs and filter options from `usePayrollModel()`; CSV via `exportPayrollFn` (neutralize leading `= + - @`); confirm dialog maps to actions 3.4                                                                                                                                                                                                   |
| Onboarding                      | `src/routes/dashboard.onboarding.tsx`, `src/locales/{es,en}/onboarding.ts`                                                                                                                                                                                                                                 | hires list rule 1.6; checklists via `useChecklists('onboarding')` / `useChecklistSaver`; preboarding link via `actions.preboardingLink`; optional "Finalizar" → `completeOnboarding`                                                                                                                                                                                                    |
| Offboarding                     | `src/routes/dashboard.offboarding.tsx`, `src/locales/{es,en}/offboarding.ts`                                                                                                                                                                                                                               | leaving list rule 1.6; checklists kind `offboarding`; cancel via `actions.cancelExit`; drop dead local `cancelledExits`                                                                                                                                                                                                                                                                 |
| Records                         | `src/routes/dashboard.records.tsx`, `src/locales/{es,en}/records.ts`                                                                                                                                                                                                                                       | list from `usePayrollModel().all` with `p.fileNumber`; drop `personnelRecords`/`employees` imports (keep `hasPdf` demo flag by file number or remove); detail via `useEmployeeDetail`; sensitive fields show "—" unless `canEditSensitive`; doc matching per 3.5; `?person=` per 3.5                                                                                                    |
| Analytics                       | `src/routes/dashboard.analytics.tsx`, `src/routes/dashboard.surveys.tsx`, `src/routes/dashboard.admin.tsx` (seat count only), `src/locales/{es,en}/{analytics,surveys}.ts`                                                                                                                                 | read-only swaps to `usePayrollModel()`; survey storage stays local                                                                                                                                                                                                                                                                                                                      |
| Home + calendar + notifications | `src/routes/dashboard.index.tsx`, `src/routes/dashboard.calendar.tsx`, `src/components/notifications-popover.tsx`, `src/components/humi-chat.tsx`, `src/components/use-template-dialog.tsx`, `src/routes/dashboard.documents.tsx`, `src/locales/{es,en}/{home,calendar,shell,humi,documents,templates}.ts` | `notifications-popover` → `useNotifications`; documents: `notifySigned` → `notify.signed`, recipients from `usePayrollModel().active` (still name-keyed)                                                                                                                                                                                                                                |
| New-hire wizard                 | `src/components/new-hire-wizard.tsx`, `src/locales/{es,en}/newHire.ts`                                                                                                                                                                                                                                     | catalog via `useOrgCatalog`; leads = active people (value = employee uuid, label = name); drafts via `useEmployeeDrafts`/`saveDraft`/`removeDraft`; file number preview; `hire` with `startOnboarding` flag; duplicate errors from server codes; record docs keyed by the returned uuid; "view record" navigates with `person: id`; fix: "Ir a Onboarding" only after a successful hire |
| Preboarding                     | `src/routes/preboarding.$token.tsx`, `src/locales/{es,en}/preboarding.ts`                                                                                                                                                                                                                                  | `resolvePreboardingTokenFn` in the route loader (public, SSR ok); invalid/expired → existing invalid-link UI; uploads stay in `record-store` (local, B3) keyed by the resolved uuid                                                                                                                                                                                                     |

Stays client-side until B3/B5: files (`file-store`, IndexedDB), record docs and folders,
preboarding uploads, documents/e-signature (`huma-documents`), surveys (templates, launched,
finished), email templates, calendar custom events, analytics goals, admin "people"
(`huma-admin-people`), billing/plan, settings (logo, company name, menu order, theme).

### 5.3 P2 Cleanup

Done: `people-store.ts` and `payroll-model.ts` deleted; the legacy tests run on
`demoRoster()` + `buildPayrollModel`; people seeds moved from `sample-data.ts` to
`src/lib/demo-people.ts` (imported only by `people/demo-rows.ts`); unused demo exports removed
from `sample-data.ts`; the shell calls `setNotificationScope` and `clearLegacyPeopleStorage`;
Spanish data docs in `docs/DATA.md`. Original plan:

Call `clearLegacyPeopleStorage()` from `dashboard-shell.tsx` (6.1). Delete `src/lib/people-store.ts`
and the legacy `payrollModel(state, today)`; `grep` must show no
client import of `demo-roster` and no people seeds from `sample-data` outside `src/lib/people/demo-rows.ts`,
tests and `scripts/`. Update `docs/AUTH.md` ("Los datos de negocio siguen en localStorage" →
only the B3/B5 list above).

---

## 6. Local data and "today"

### 6.1 Existing localStorage

`src/lib/legacy-storage.ts` → `clearLegacyPeopleStorage()` (written in P0, **called only from P2**, when nothing reads
people-store any more), called once from the dashboard shell
on mount (client only), removes: `huma-people-store`, `huma-onboarding-checklists`,
`huma-offboarding-checklists`. Their content is **ignored, not migrated** (demo data, name-keyed,
not tenant-scoped). Notifications from the old store are lost on purpose. Record docs, folders,
preboarding uploads and every other key in 5.2 are kept untouched.

Notifications (decision: client-side in B2): `src/lib/notification-store.ts`, same
`Notification` type and the same two demo notifications as initial state, stored under
`huma-notifications:<organizationId>`; the shell calls `setNotificationScope(orgId)` before
rendering. API: `useNotifications()`, `notify.onboardingStarted(name)`, `notify.exitStarted(name, date?)`,
`notify.exitCancelled(name)`, `notify.reactivated(name)`, `notify.newHire(name, fileNumber)`,
`notify.signed(recipient, doc)`, `markAllRead()`, `markRead(id)`, `clear()`. Server persistence
is deferred.

### 6.2 One "today"

Today pages use local `toLocaleDateString("sv-SE")` while the wizard and `addPerson` use UTC
`toISOString().slice(0, 10)`, which drift after 21:00 in Argentina. B2 rule: **the organization's
timezone defines today**, on both sides.

- `src/lib/org-today.ts`: `DEFAULT_TIMEZONE = "America/Argentina/Buenos_Aires"`;
  `orgToday(timeZone: string, now = new Date()): string` using
  `new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now)`;
  `addDays(iso, n)` (UTC-noon arithmetic, as `onboarding-model` does).
- `useOrgToday()` reads `organizationTimezone` of the active membership from the dashboard route
  context and re-renders at local midnight of that zone (one timer).
- Server: `orgToday(ctx.timezone)` in TS; `private.org_today(org)` in SQL (stage at hire,
  `complete_offboarding`/`reactivate` checks, view `lifecycle`).
- Any migrated file must not compute "today" any other way. `demo-roster.ts` / `sample-data.ts`
  relative dates are only evaluated by the seed and tests.

---

## 7. Definition of done (per agent)

`bun run typecheck`, `bun run lint` (0 errors), `bunx vitest run`, `bun run format:check`
(prettier on touched files), `bun run build`; P0 also `bunx supabase db reset` +
`bunx supabase test db` green and `admin:seed-demo` run twice against a local org (second run
inserts 0). P1: the module works against the seeded local org under
`bunx --bun vite dev --port 8081`, with an owner and with a `member` that has only the module's
`view` permission (read-only, mutations 403 with the error toast). There is no UI for
`module_permissions` yet; grant it on the local DB (psql on the DB URL from `bunx supabase status`):

```sql
insert into public.module_permissions (membership_id, module, access)
select m.id, 'payroll', 'view'
from public.memberships m
join auth.users u on u.id = m.user_id
where u.email = 'member@example.test'
on conflict (membership_id, module) do update set access = excluded.access;
```
