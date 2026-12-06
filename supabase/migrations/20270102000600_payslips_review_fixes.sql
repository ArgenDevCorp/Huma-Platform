-- B15 security review (T13): 1:1 upload check for employees found by the CUIL fallback.
--
-- payslip_check_match (latest: 20270102000100_payslips.sql, only B15 defines it) rejected every
-- upload of an employee whose document is a passport or "other" but who has a CUIL loaded: the
-- fallback of decision 15 finds them by decrypting the CUIL in the Worker, but the upload check
-- compared the DNI-derived HMACs with the passport HMAC and counted a match_mismatch (20 per hour
-- cut the whole upload). Now `cuil_confirmed` without a matching HMAC is accepted exactly where
-- the fallback can reach the employee: CUIL loaded and no DNI HMAC (none, or passport / other).
-- `cuil_dni` still needs the HMAC. Same signature, grants unchanged (private, no grants).
create or replace function private.payslip_check_match(p_org uuid, p_employee uuid, p_match jsonb)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_method public.payslip_match_method;
  v_hmac text;
  v_type text;
  v_has_cuil boolean;
  v_number integer;
  v_by_number boolean;
begin
  if p_match is null or jsonb_typeof(p_match) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_match) k
                where k not in ('method', 'docHmacs', 'fileNumber', 'source', 'pageFrom', 'pageTo', 'sourceEntry'))
     or (p_match ? 'docHmacs' and (jsonb_typeof(p_match -> 'docHmacs') <> 'array'
                                   or jsonb_array_length(p_match -> 'docHmacs') > 4
                                   or exists (select 1 from jsonb_array_elements(p_match -> 'docHmacs') h
                                              where jsonb_typeof(h) <> 'string' or (h #>> '{}') !~ '^[0-9a-f]{64}$')))
  then
    raise exception 'invalid match' using errcode = '22023';
  end if;
  v_method := (p_match ->> 'method')::public.payslip_match_method;
  if v_method is null then
    raise exception 'invalid match' using errcode = '22023';
  end if;
  if v_method = 'manual' then
    return true;
  end if;
  if v_method = 'file_number' then
    select coalesce(s.match_by_file_number, false) into v_by_number
    from public.payslip_settings s where s.organization_id = p_org;
    v_number := (p_match ->> 'fileNumber')::integer;
    return coalesce(v_by_number, false) and v_number is not null and exists (
      select 1 from public.employees e where e.organization_id = p_org and e.id = p_employee and e.file_number = v_number);
  end if;
  select s.document_hmac, s.document_type::text, s.cuil is not null
    into v_hmac, v_type, v_has_cuil
  from public.employee_sensitive s
  where s.organization_id = p_org and s.employee_id = p_employee;
  if v_hmac is not null and exists (
       select 1 from jsonb_array_elements_text(coalesce(p_match -> 'docHmacs', '[]')) h where h = v_hmac) then
    return true;
  end if;
  if v_method = 'cuil_dni' then
    return false;
  end if;
  -- cuil_confirmed without a matching HMAC: the Worker confirmed the decrypted CUIL itself
  -- (fallback of decision 15). Only where that fallback reaches: a CUIL and no DNI HMAC.
  return coalesce(v_has_cuil, false) and (v_hmac is null or coalesce(v_type in ('passport', 'other'), false));
exception when invalid_text_representation or numeric_value_out_of_range then
  raise exception 'invalid match' using errcode = '22023';
end;
$$;

-- Match oracle (latest: 20270102000100_payslips.sql, only B15 defines it). Decision 19: it only
-- echoes an input HMAC that matched. A row found by file number alone (match_by_file_number)
-- returned its stored document_hmac, so a direct REST call could collect the blind index of
-- every employee by file number. Now matched_hmac is null unless that HMAC was sent. Same
-- signature and grants.
create or replace function public.payslip_match_candidates(
  p_org uuid,
  p_doc_hmacs text[],
  p_file_numbers integer[],
  p_period date
)
returns table (employee_id uuid, matched_hmac text, file_number integer, full_name text, department_name text,
               stage public.employee_stage, exit_date date, contract_type public.contract_type,
               has_email boolean, eligible boolean, has_cuil boolean)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_by_number boolean;
  v_n integer;
begin
  perform private.require_access(p_org, array['payslips']::public.app_module[], 'edit');
  if p_period is null or extract(day from p_period) <> 1
     or coalesce(cardinality(p_doc_hmacs), 0) > 1000 or coalesce(cardinality(p_file_numbers), 0) > 1000
     or exists (select 1 from unnest(p_doc_hmacs) h where h is null or h !~ '^[0-9a-f]{64}$') then
    raise exception 'invalid match request' using errcode = '22023';
  end if;
  v_n := ceil(coalesce(cardinality(p_doc_hmacs), 0) / 4.0)::integer + coalesce(cardinality(p_file_numbers), 0);
  if not private.rate_limit_add('payslip:match:' || (select auth.uid())::text, v_n, 6000, 3600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  select coalesce(s.match_by_file_number, false) into v_by_number
  from public.payslip_settings s where s.organization_id = p_org;
  v_by_number := coalesce(v_by_number, false);

  perform private.write_audit(p_org, 'payslip.match_run', 'organization', p_org::text,
    jsonb_build_object('items', v_n), null);

  return query
  select e.id, case when s.document_hmac = any (coalesce(p_doc_hmacs, '{}')) then s.document_hmac end, e.file_number, e.full_name, dep.name, e.stage, e.exit_date, e.contract_type,
         private.employee_mail(p_org, e.id, e.stage = 'exited') is not null,
         private.payslip_eligible(p_org, e.id, p_period), s.cuil is not null
  from public.employees e
  left join public.employee_sensitive s on s.organization_id = e.organization_id and s.employee_id = e.id
  left join public.departments dep on dep.organization_id = e.organization_id and dep.id = e.department_id
  where e.organization_id = p_org
    and ((s.document_hmac is not null and s.document_hmac = any (coalesce(p_doc_hmacs, '{}')))
         or (v_by_number and e.file_number = any (coalesce(p_file_numbers, '{}'))));
end;
$$;

