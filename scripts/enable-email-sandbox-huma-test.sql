-- One-off (staging): turns the org mail sandbox on for the organization named 'HUMA Test' and
-- lets only *@staging-mail.sekai.com.ar get real mail. DO NOT run in production.
--
-- Run it by hand in the Supabase SQL editor of the STAGING project (it runs as postgres, so it
-- writes the audit row itself instead of calling the owner-only RPC set_email_sandbox).
-- Alternative without SQL: as owner of "HUMA Test", Ajustes -> "Modo prueba de mails".
-- Idempotent; fails if there is not exactly one org with that name.
begin;

do $$
declare
  v_org uuid;
  v_count integer;
begin
  select count(*), min(id::text)::uuid into v_count, v_org
  from public.organizations where name = 'HUMA Test';
  if v_count <> 1 then
    raise exception 'expected exactly one organization named HUMA Test, found %', v_count;
  end if;

  update public.organizations
  set email_sandbox = true,
      email_sandbox_allowlist = array['*@staging-mail.sekai.com.ar']
  where id = v_org;

  perform private.write_audit(v_org, 'organization.email_sandbox_updated', 'organization', v_org::text,
    jsonb_build_object('enabled', true, 'allowlist_count', 1, 'source', 'script'), null);
end $$;

select id, name, email_sandbox, email_sandbox_allowlist
from public.organizations where name = 'HUMA Test';

commit;
