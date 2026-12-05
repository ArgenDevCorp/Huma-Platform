-- B10 part B, phase 1: application-level encryption of sensitive data (docs/B10-ENCRYPTION.md).
-- The Worker encrypts (AES-256-GCM) and computes the document blind index; Postgres only ever
-- receives envelopes `v1.<dek_version>.<iv>.<ciphertext>` and an HMAC. Phase 1 checks still
-- accept the old plaintext formats (transition); phase 2 (B3) makes them envelope-only.

-- ---------------------------------------------------------------------------
-- Per-organization keys (wrapped with the master key, never readable by users)
-- ---------------------------------------------------------------------------
create type public.org_key_purpose as enum ('data', 'index');

create table public.org_keys (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  purpose public.org_key_purpose not null,
  version integer not null check (version >= 1),
  kek_id text not null check (kek_id ~ '^[a-z0-9:-]{1,64}$'),
  wrapped_key text not null check (wrapped_key ~ '^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{64}$'),
  status text not null default 'active' check (status in ('active', 'retired')),
  created_at timestamptz not null default now(),
  retired_at timestamptz,
  primary key (organization_id, purpose, version)
);
create unique index org_keys_one_active on public.org_keys (organization_id, purpose) where status = 'active';

alter table public.org_keys enable row level security;
alter table public.org_keys force row level security;
-- No policies and no grants for anon/authenticated: only the server (secret key) reads them,
-- after its own permission check.
revoke all on public.org_keys from public, anon, authenticated, service_role;
-- service_role gets no delete/truncate (Supabase's default privileges grant it everything):
-- losing a key loses every envelope it sealed, so keys are only deleted by
-- public.delete_retired_org_key, which checks that nothing uses them.
grant select, insert, update on public.org_keys to service_role;

-- Lazy, idempotent creation of version 1 of both keys. If two Workers race, the first insert
-- wins and both get the stored rows back (the loser never uses its own keys).
create or replace function public.create_org_keys(p_org uuid, p_data_wrapped text, p_index_wrapped text, p_kek_id text)
returns table (purpose public.org_key_purpose, version integer, kek_id text, wrapped_key text, status text)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_inserted integer;
begin
  if not exists (select 1 from public.organizations o where o.id = p_org) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  insert into public.org_keys (organization_id, purpose, version, kek_id, wrapped_key)
  values (p_org, 'data', 1, p_kek_id, p_data_wrapped), (p_org, 'index', 1, p_kek_id, p_index_wrapped)
  on conflict do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted > 0 then
    perform private.write_audit(p_org, 'org_keys.created', 'organization', p_org::text,
      jsonb_build_object('kekId', p_kek_id), null);
  end if;
  return query
    select k.purpose, k.version, k.kek_id, k.wrapped_key, k.status
    from public.org_keys k
    where k.organization_id = p_org and k.status = 'active'
    order by k.purpose;
end;
$$;

-- ---------------------------------------------------------------------------
-- employee_sensitive: envelopes + blind index
-- ---------------------------------------------------------------------------
alter table public.employee_sensitive
  drop constraint employee_sensitive_document_number_check,
  drop constraint employee_sensitive_cuil_check,
  drop constraint employee_sensitive_tax_id_check,
  drop constraint employee_sensitive_bank_account_check,
  drop constraint employee_sensitive_bank_alias_check,
  drop constraint employee_sensitive_emergency_contacts_check,
  drop constraint employee_sensitive_org_document_key;

alter table public.employee_sensitive alter column emergency_contacts drop default;
alter table public.employee_sensitive alter column emergency_contacts drop not null;
alter table public.employee_sensitive alter column emergency_contacts type text
  using case when emergency_contacts = '[]'::jsonb then null else emergency_contacts::text end;

alter table public.employee_sensitive add column document_hmac text
  constraint employee_sensitive_document_hmac_check check (document_hmac ~ '^[0-9a-f]{64}$');

-- Transitional (phase 1): a v1 envelope or the old plaintext format. The envelope pattern is
-- shared with src/server/crypto/envelope.ts (ENVELOPE_PATTERN_SOURCE; a test compares them).
alter table public.employee_sensitive
  add constraint employee_sensitive_document_number_check check (length(document_number) <= 512 and (
    document_number ~ '^v1\.[1-9][0-9]{0,8}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$'
    or document_number ~ '^[A-Za-z0-9.-]{5,15}$')),
  add constraint employee_sensitive_cuil_check check (length(cuil) <= 512 and (
    cuil ~ '^v1\.[1-9][0-9]{0,8}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$'
    or cuil ~ '^\d{2}-?\d{7,8}-?\d$')),
  add constraint employee_sensitive_tax_id_check check (length(tax_id) <= 512 and (
    tax_id ~ '^v1\.[1-9][0-9]{0,8}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$'
    or length(tax_id) <= 30)),
  add constraint employee_sensitive_bank_account_check check (length(bank_account) <= 512 and (
    bank_account ~ '^v1\.[1-9][0-9]{0,8}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$'
    or bank_account ~ '^\d{22}$')),
  add constraint employee_sensitive_bank_alias_check check (length(bank_alias) <= 512 and (
    bank_alias ~ '^v1\.[1-9][0-9]{0,8}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$'
    or bank_alias ~ '^[A-Za-z0-9.-]{6,20}$')),
  add constraint employee_sensitive_emergency_contacts_check check (length(emergency_contacts) <= 4096 and (
    emergency_contacts ~ '^v1\.[1-9][0-9]{0,8}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$'
    or left(emergency_contacts, 1) = '[')),
  -- An encrypted document always has its blind index; an index never exists without a document.
  -- (Phase 2 tightens this to `(document_number is null) = (document_hmac is null)`.)
  add constraint employee_sensitive_document_hmac_pair check (
    (document_hmac is null or document_number is not null)
    and (document_hmac is not null or document_number is null or document_number !~ '^v1\.')),
  add constraint employee_sensitive_org_document_hmac_key unique (organization_id, document_hmac);

-- ---------------------------------------------------------------------------
-- Sensitive patches (§5.1, §5.2)
-- ---------------------------------------------------------------------------
-- Columns whose values are envelopes: any value received counts as a change (random IV), the
-- Worker only sends the fields that really changed.
create or replace function private.encrypted_sensitive_columns()
returns text[]
language sql immutable set search_path = ''
as $$
  select array['document_number', 'cuil', 'tax_id', 'bank_account', 'bank_alias', 'emergency_contacts'];
$$;

-- Pairing rules of document_number and document_hmac on an already column-mapped patch.
create or replace function private.check_document_pair(p_cols jsonb)
returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  v_num_set boolean := p_cols ? 'document_number' and jsonb_typeof(p_cols -> 'document_number') <> 'null';
  v_hmac_set boolean := p_cols ? 'document_hmac' and jsonb_typeof(p_cols -> 'document_hmac') <> 'null';
begin
  if v_num_set <> v_hmac_set then
    raise exception 'document_number and document_hmac go together' using errcode = '22023';
  end if;
  if p_cols ? 'document_number' and not v_num_set then
    return p_cols || jsonb_build_object('document_hmac', null);
  end if;
  return p_cols;
end;
$$;

-- Same signature as B3; the change detection follows §5.2 and document_hmac is never listed.
create or replace function private.apply_sensitive_patch(
  p_org uuid,
  p_employee uuid,
  p_patch jsonb,
  p_allowed text[],
  p_actor uuid,
  p_source text
)
returns text[]
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_stage public.employee_stage;
  v_old public.employee_sensitive;
  v_new public.employee_sensitive;
  v_cols jsonb;
  v_fields text[];
begin
  select e.stage into v_stage from public.employees e where e.organization_id = p_org and e.id = p_employee;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  v_cols := private.check_document_pair(private.patch_to_columns(p_patch, p_allowed));

  insert into public.employee_sensitive (employee_id, organization_id) values (p_employee, p_org)
  on conflict (employee_id) do nothing;
  select * into v_old from public.employee_sensitive es where es.employee_id = p_employee for update;
  v_new := jsonb_populate_record(v_old, v_cols);

  -- The blind index covers type and number: changing the type of a stored document needs a
  -- fresh index (the Worker re-sends the number with it).
  if v_cols ? 'document_type' and not (v_cols ? 'document_hmac')
     and v_new.document_number is not null and v_new.document_type is distinct from v_old.document_type then
    raise exception 'document_type change needs document_hmac' using errcode = '22023';
  end if;

  select coalesce(array_agg(k.key order by k.key), '{}') into v_fields
  from jsonb_each(v_cols) as k
  where k.key <> 'document_hmac'
    and (k.key = any (private.encrypted_sensitive_columns())
         or to_jsonb(v_new) -> k.key is distinct from to_jsonb(v_old) -> k.key);
  if cardinality(v_fields) = 0 then
    return v_fields;
  end if;

  update public.employee_sensitive set
    document_type = v_new.document_type, document_number = v_new.document_number,
    document_hmac = v_new.document_hmac, cuil = v_new.cuil, tax_id = v_new.tax_id,
    bank_name = v_new.bank_name, bank_account = v_new.bank_account, bank_alias = v_new.bank_alias,
    emergency_contacts = v_new.emergency_contacts
  where employee_id = p_employee;

  insert into public.employment_lifecycle_events
    (organization_id, employee_id, event_type, effective_date, from_stage, to_stage, changes, actor_user_id)
  values (p_org, p_employee, 'sensitive_updated', private.org_today(p_org), v_stage, v_stage,
    case when p_source is null then jsonb_build_object('fields', to_jsonb(v_fields))
         else jsonb_build_object('source', p_source, 'fields', to_jsonb(v_fields)) end,
    p_actor);
  return v_fields;
end;
$$;

create or replace function public.update_employee_sensitive(p_org uuid, p_employee uuid, p_patch jsonb, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_fields text[];
begin
  perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  perform private.lock_employee(p_org, p_employee);
  v_fields := private.apply_sensitive_patch(p_org, p_employee, p_patch,
    array['document_type', 'document_number', 'document_hmac', 'cuil', 'tax_id', 'bank_name', 'bank_account',
          'bank_alias', 'emergency_contacts'],
    (select auth.uid()), null);
  if cardinality(v_fields) = 0 then
    return;
  end if;
  perform private.write_audit(p_org, 'employee_sensitive.updated', 'employee', p_employee::text,
    jsonb_build_object('fields', to_jsonb(v_fields)), p_ip);
end;
$$;

-- ---------------------------------------------------------------------------
-- hire_employee: the Worker may choose the employee id (`id` in p_employee) so the envelopes
-- of the sensitive data can be bound to it (AAD) before the row exists. Same signature.
-- ---------------------------------------------------------------------------
create or replace function public.hire_employee(
  p_org uuid,
  p_employee jsonb,
  p_personal jsonb,
  p_sensitive jsonb,
  p_start_onboarding boolean,
  p_draft_id uuid,
  p_ip inet default null
)
returns table (id uuid, file_number integer)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_emp public.employees;
  v_personal public.employee_personal;
  v_sensitive public.employee_sensitive;
  v_today date;
  v_stage public.employee_stage;
  v_initial public.employee_stage;
  v_id uuid;
  v_file integer;
  v_has_sensitive boolean := p_sensitive is not null and p_sensitive <> '{}'::jsonb
    and jsonb_typeof(p_sensitive) = 'object';
  v_cols jsonb;
begin
  perform private.require_access(p_org, array['payroll', 'records']::public.app_module[], 'edit');
  if v_has_sensitive then
    perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  end if;
  if p_employee is null or jsonb_typeof(p_employee) <> 'object' then
    raise exception 'employee is required' using errcode = '22023';
  end if;

  v_emp := jsonb_populate_record(null::public.employees, private.patch_to_columns(
    p_employee - 'departmentName' - 'country' - 'city' - 'id',
    array['first_name', 'last_name', 'work_email', 'position', 'manager_id', 'modality', 'contract_type',
          'work_schedule', 'gender', 'gender_other', 'birth_date', 'hire_date']));
  if v_emp.first_name is null or v_emp.hire_date is null then
    raise exception 'first name and hire date are required' using errcode = '22023';
  end if;
  perform private.check_manager(p_org, null, v_emp.manager_id);

  v_today := private.org_today(p_org);
  v_initial := case when v_emp.hire_date > v_today then 'upcoming_hire'::public.employee_stage else 'active'::public.employee_stage end;
  v_stage := case when coalesce(p_start_onboarding, false) then 'onboarding' else v_initial end;

  insert into public.employees as e (
    id, organization_id, first_name, last_name, work_email, position, department_id, location_id, manager_id,
    modality, contract_type, work_schedule, gender, gender_other, birth_date, hire_date, stage, created_by
  ) values (
    coalesce((p_employee ->> 'id')::uuid, gen_random_uuid()),
    p_org, v_emp.first_name, coalesce(v_emp.last_name, ''), v_emp.work_email, v_emp.position,
    private.resolve_department(p_org, p_employee ->> 'departmentName'),
    private.resolve_location(p_org, p_employee ->> 'country', p_employee ->> 'city'),
    v_emp.manager_id, coalesce(v_emp.modality, 'remote'), v_emp.contract_type, v_emp.work_schedule,
    v_emp.gender, v_emp.gender_other, v_emp.birth_date, v_emp.hire_date, v_stage, (select auth.uid())
  )
  returning e.id, e.file_number into v_id, v_file;

  v_personal := jsonb_populate_record(null::public.employee_personal, private.patch_to_columns(p_personal,
    array['personal_email', 'phone', 'nationality', 'residence_country', 'has_children', 'children_count',
          'native_language', 'secondary_languages', 'has_university', 'career']));
  insert into public.employee_personal (
    employee_id, organization_id, personal_email, phone, nationality, residence_country, has_children,
    children_count, native_language, secondary_languages, has_university, career
  ) values (
    v_id, p_org, v_personal.personal_email, v_personal.phone, v_personal.nationality,
    v_personal.residence_country, coalesce(v_personal.has_children, false), v_personal.children_count,
    v_personal.native_language, coalesce(v_personal.secondary_languages, '{}'),
    coalesce(v_personal.has_university, false), v_personal.career
  );

  if v_has_sensitive then
    v_cols := private.check_document_pair(private.patch_to_columns(p_sensitive,
      array['document_type', 'document_number', 'document_hmac', 'cuil', 'tax_id', 'bank_name', 'bank_account',
            'bank_alias', 'emergency_contacts']));
    v_sensitive := jsonb_populate_record(null::public.employee_sensitive, v_cols);
    insert into public.employee_sensitive (
      employee_id, organization_id, document_type, document_number, document_hmac, cuil, tax_id, bank_name,
      bank_account, bank_alias, emergency_contacts
    ) values (
      v_id, p_org, v_sensitive.document_type, v_sensitive.document_number, v_sensitive.document_hmac,
      v_sensitive.cuil, v_sensitive.tax_id, v_sensitive.bank_name, v_sensitive.bank_account,
      v_sensitive.bank_alias, v_sensitive.emergency_contacts
    );
  end if;

  perform private.add_lifecycle_event(p_org, v_id, 'hired', v_emp.hire_date, null, v_initial,
    jsonb_build_object('to', jsonb_build_object('stage', v_initial)));
  if v_stage = 'onboarding' then
    perform private.add_lifecycle_event(p_org, v_id, 'onboarding_started', v_today, v_initial, 'onboarding');
  end if;

  if p_draft_id is not null then
    delete from public.employee_drafts d where d.id = p_draft_id and d.organization_id = p_org;
  end if;

  perform private.write_audit(p_org, 'employee.hired', 'employee', v_id::text,
    jsonb_build_object('fileNumber', v_file, 'stage', v_stage, 'withSensitive', v_has_sensitive), p_ip);

  return query select v_id, v_file;
end;
$$;

-- ---------------------------------------------------------------------------
-- Preboarding (§5.3)
-- ---------------------------------------------------------------------------
-- Same as B3 plus organizationId/employeeId: the function is service_role only, and the server
-- needs them to encrypt before submitting. The server never forwards them to the browser.
create or replace function public.preboarding_resolve(p_token_hash text, p_ip inet)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_link public.preboarding_links;
  v_status text;
  v_ok boolean;
  v_ip_ok boolean;
  v_tok_ok boolean;
  v_first text;
  v_org_name text;
  v_consent text;
begin
  v_ok := private.pb_invalid_ok(p_ip);
  v_ip_ok := private.rate_limit_hit(private.pb_ip_bucket('resolve', p_ip), 60, 600);
  if not (v_ok and v_ip_ok) then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  if p_token_hash ~ '^[0-9a-f]{64}$' then
    select * into v_link from public.preboarding_links pl where pl.token_hash = p_token_hash;
  end if;
  if v_link.id is not null then
    v_tok_ok := private.rate_limit_hit('pb:resolve:tok:' || v_link.token_hash, 120, 3600);
    if not v_tok_ok then
      return jsonb_build_object('status', 'rate_limited');
    end if;
  end if;
  v_status := private.pb_link_status(v_link);
  if v_status = 'invalid' then
    perform private.pb_count_invalid(p_ip);
  end if;
  if v_status <> 'ok' then
    return jsonb_build_object('status', v_status);
  end if;

  select e.first_name into v_first from public.employees e
  where e.organization_id = v_link.organization_id and e.id = v_link.employee_id;
  select o.name into v_org_name from public.organizations o where o.id = v_link.organization_id;
  select s.consent_version into v_consent from public.preboarding_submissions s where s.link_id = v_link.id;
  return jsonb_build_object(
    'status', 'ok',
    'firstName', v_first,
    'orgName', v_org_name,
    'collectSensitive', v_link.collect_sensitive,
    'consented', v_consent is not null,
    'consentVersion', v_consent,
    'uploadsRemaining', 10 - v_link.upload_count,
    'bytesRemaining', 52428800 - v_link.upload_bytes,
    'organizationId', v_link.organization_id,
    'employeeId', v_link.employee_id
  );
end;
$$;

-- Same as B4 (mails to HR) with document_hmac allowed (never listed in fields) and the new
-- blind-index constraint mapped to duplicate_document.
create or replace function public.preboarding_submit(p_token_hash text, p_personal jsonb, p_sensitive jsonb, p_ip inet)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_link public.preboarding_links;
  v_status text;
  v_ok boolean;
  v_ip_ok boolean;
  v_tok_ok boolean;
  v_sub public.preboarding_submissions;
  v_personal jsonb := coalesce(p_personal, '{}'::jsonb);
  v_sensitive jsonb := coalesce(p_sensitive, '{}'::jsonb);
  v_personal_allowed text[] := array['personal_email', 'phone', 'nationality', 'residence_country', 'has_children',
    'children_count', 'native_language', 'secondary_languages', 'has_university', 'career'];
  v_sensitive_allowed text[] := array['document_type', 'document_number', 'document_hmac', 'cuil',
    'emergency_contacts'];
  v_fields text[];
  v_name text;
  v_constraint text;
  v_member record;
begin
  v_ok := private.pb_invalid_ok(p_ip);
  v_ip_ok := private.rate_limit_hit(private.pb_ip_bucket('submit', p_ip), 20, 3600);
  if not (v_ok and v_ip_ok) then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  if p_token_hash ~ '^[0-9a-f]{64}$' then
    select * into v_link from public.preboarding_links pl where pl.token_hash = p_token_hash for update;
  end if;
  if v_link.id is not null then
    v_tok_ok := private.rate_limit_hit('pb:submit:tok:' || v_link.token_hash, 10, 3600);
    if not v_tok_ok then
      return jsonb_build_object('status', 'rate_limited');
    end if;
  end if;
  v_status := private.pb_link_status(v_link);
  if v_status = 'invalid' then
    perform private.pb_count_invalid(p_ip);
  end if;
  if v_status <> 'ok' then
    return jsonb_build_object('status', v_status);
  end if;
  select * into v_sub from public.preboarding_submissions s where s.link_id = v_link.id for update;
  if not found then
    return jsonb_build_object('status', 'consent_required');
  end if;

  begin
    if jsonb_typeof(v_personal) <> 'object' or jsonb_typeof(v_sensitive) <> 'object' then
      raise exception 'patches must be objects' using errcode = '22023';
    end if;
    if v_sensitive <> '{}'::jsonb and not v_link.collect_sensitive then
      raise exception 'sensitive data not collected by this link' using errcode = '22023';
    end if;
    select coalesce(array_agg(k order by k), '{}') into v_fields
    from (
      select jsonb_object_keys(private.patch_to_columns(v_personal, v_personal_allowed)) k
      union
      select jsonb_object_keys(private.patch_to_columns(v_sensitive, v_sensitive_allowed))
    ) f
    where k <> 'document_hmac';
    if cardinality(v_fields) = 0 and v_sub.files_submitted = 0 then
      raise exception 'nothing to submit' using errcode = '22023';
    end if;

    if v_personal <> '{}'::jsonb then
      perform private.apply_personal_patch(v_link.organization_id, v_link.employee_id, v_personal,
        v_personal_allowed, null, 'preboarding');
    end if;
    if v_sensitive <> '{}'::jsonb then
      perform private.apply_sensitive_patch(v_link.organization_id, v_link.employee_id, v_sensitive,
        v_sensitive_allowed, null, 'preboarding');
    end if;

    update public.preboarding_submissions set submitted_at = now(), submit_ip = p_ip, fields_submitted = v_fields
    where id = v_sub.id;
    update public.preboarding_links set completed_at = now() where id = v_link.id;
    update public.preboarding_links set revoked_at = now()
    where organization_id = v_link.organization_id and employee_id = v_link.employee_id
      and id <> v_link.id and revoked_at is null and completed_at is null and expires_at > now();

    select e.full_name into v_name from public.employees e
    where e.organization_id = v_link.organization_id and e.id = v_link.employee_id;
    insert into public.org_notifications (organization_id, kind, module, employee_id, params)
    values (v_link.organization_id, 'preboarding_submitted', 'onboarding', v_link.employee_id,
      jsonb_build_object('employeeName', v_name, 'files', v_sub.files_submitted, 'fields', cardinality(v_fields)));

    -- B4: mail to subscribed active members who still hold onboarding:view, if the org enabled it.
    if exists (select 1 from public.email_automations a
               where a.organization_id = v_link.organization_id and a.type = 'preboarding_submitted_hr'
                 and a.enabled) then
      for v_member in
        select s.user_id, u.email::text as email
        from public.email_member_subscriptions s
        join public.memberships m on m.organization_id = s.organization_id and m.user_id = s.user_id
        join auth.users u on u.id = s.user_id
        where s.organization_id = v_link.organization_id and s.type = 'preboarding_submitted'
          and m.status = 'active'
          and (m.role in ('owner', 'admin') or exists (
            select 1 from public.module_permissions p
            where p.membership_id = m.id and p.module = 'onboarding' and p.access >= 'view'))
      loop
        perform private.email_enqueue_auto(v_link.organization_id, 'preboarding_submitted',
          'preboarding_submitted', null, 'member', v_member.user_id, v_member.email,
          jsonb_build_object('employeeId', v_link.employee_id, 'submissionId', v_sub.id),
          'pb_submitted:' || v_sub.id || ':' || v_member.user_id);
      end loop;
    end if;

    perform private.write_audit(v_link.organization_id, 'preboarding.submitted', 'employee',
      v_link.employee_id::text, jsonb_build_object('linkId', v_link.id, 'fields', to_jsonb(v_fields),
        'files', v_sub.files_submitted), p_ip);
  exception
    when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint in ('employee_sensitive_org_document_hmac_key', 'employee_sensitive_org_document_key') then
        return jsonb_build_object('status', 'duplicate_document');
      end if;
      return jsonb_build_object('status', 'invalid');
    when sqlstate '22000' or sqlstate '22001' or sqlstate '22003' or sqlstate '22007' or sqlstate '22008'
      or sqlstate '22023' or sqlstate '22P02' or sqlstate '23502' or sqlstate '23514' or sqlstate '2202E' then
      return jsonb_build_object('status', 'invalid');
  end;
  return jsonb_build_object('status', 'ok');
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on function public.create_org_keys(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.create_org_keys(uuid, text, text, text) to service_role;
revoke all on function private.encrypted_sensitive_columns() from public, anon, authenticated;
revoke all on function private.check_document_pair(jsonb) from public, anon, authenticated;
