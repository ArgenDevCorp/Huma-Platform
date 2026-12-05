-- B10 part B, phase 2 (docs/B10-ENCRYPTION.md §7). NOT a migration yet, on purpose.
--
-- Promote it to supabase/migrations/<timestamp>_encryption_phase2.sql only after
-- `bun run admin:encrypt-sensitive` has run in staging AND in production and its control query
-- gave 0 in both. Every merge to main runs `supabase db push` on staging: if this file were a
-- migration before that, the guard below would make the deploy fail. When promoting it, also
-- delete the legacy-plaintext branch of the Worker (openSensitiveRow / openDraft, §5.4).

do $$
declare
  v_rows bigint;
  v_drafts bigint;
begin
  select count(*) into v_rows from public.employee_sensitive
  where (document_number is not null and document_number !~ '^v1\.')
     or (cuil is not null and cuil !~ '^v1\.') or (tax_id is not null and tax_id !~ '^v1\.')
     or (bank_account is not null and bank_account !~ '^v1\.')
     or (bank_alias is not null and bank_alias !~ '^v1\.')
     or (emergency_contacts is not null and emergency_contacts !~ '^v1\.')
     or ((document_number is null) <> (document_hmac is null));
  select count(*) into v_drafts from public.employee_drafts d
  where (d.payload ? 'docNumber' and jsonb_typeof(d.payload -> 'docNumber') = 'string'
         and d.payload ->> 'docNumber' <> '' and d.payload ->> 'docNumber' !~ '^v1\.')
     or (d.payload ? 'cuil' and jsonb_typeof(d.payload -> 'cuil') = 'string'
         and d.payload ->> 'cuil' <> '' and d.payload ->> 'cuil' !~ '^v1\.')
     or (d.payload ? 'emergency' and jsonb_typeof(d.payload -> 'emergency') not in ('null', 'string'))
     or (d.payload ? 'emergency' and jsonb_typeof(d.payload -> 'emergency') = 'string'
         and d.payload ->> 'emergency' !~ '^v1\.');
  if v_rows > 0 or v_drafts > 0 then
    raise exception 'encryption phase 2: % sensitive rows and % drafts still hold plaintext; run bun run admin:encrypt-sensitive first',
      v_rows, v_drafts;
  end if;
end $$;

alter table public.employee_sensitive
  drop constraint employee_sensitive_document_number_check,
  drop constraint employee_sensitive_cuil_check,
  drop constraint employee_sensitive_tax_id_check,
  drop constraint employee_sensitive_bank_account_check,
  drop constraint employee_sensitive_bank_alias_check,
  drop constraint employee_sensitive_emergency_contacts_check,
  drop constraint employee_sensitive_document_hmac_pair;

alter table public.employee_sensitive
  add constraint employee_sensitive_document_number_check check (length(document_number) <= 512
    and document_number ~ '^v1\.[1-9][0-9]{0,8}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$'),
  add constraint employee_sensitive_cuil_check check (length(cuil) <= 512
    and cuil ~ '^v1\.[1-9][0-9]{0,8}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$'),
  add constraint employee_sensitive_tax_id_check check (length(tax_id) <= 512
    and tax_id ~ '^v1\.[1-9][0-9]{0,8}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$'),
  add constraint employee_sensitive_bank_account_check check (length(bank_account) <= 512
    and bank_account ~ '^v1\.[1-9][0-9]{0,8}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$'),
  add constraint employee_sensitive_bank_alias_check check (length(bank_alias) <= 512
    and bank_alias ~ '^v1\.[1-9][0-9]{0,8}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$'),
  add constraint employee_sensitive_emergency_contacts_check check (length(emergency_contacts) <= 4096
    and emergency_contacts ~ '^v1\.[1-9][0-9]{0,8}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$'),
  add constraint employee_sensitive_document_hmac_pair check ((document_number is null) = (document_hmac is null));
