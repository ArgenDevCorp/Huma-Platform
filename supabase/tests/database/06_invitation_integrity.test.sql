-- Regression tests for the adversarial review: admins must not attach users of other
-- tenants directly, and invitations can only be created pending or revoked afterwards.
begin;

create extension if not exists pgtap with schema extensions;

-- Per-run suffix for slugs and mails, so the file does not depend on an empty database.
do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

select plan(12);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000006a1', ('owner6-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000006a2', ('admin6-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000006b1', ('other6-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated');
update public.profiles set first_name = 'Outsider' where user_id = '00000000-0000-0000-0000-0000000006b1';
insert into public.organizations (id, name, slug) values
  ('00000000-0000-0000-0000-00000000060a', 'Six A', 'six-a-' || current_setting('test.run')),
  ('00000000-0000-0000-0000-00000000060b', 'Six B', 'six-b-' || current_setting('test.run'));
insert into public.memberships (organization_id, user_id, role) values
  ('00000000-0000-0000-0000-00000000060a', '00000000-0000-0000-0000-0000000006a1', 'owner'),
  ('00000000-0000-0000-0000-00000000060a', '00000000-0000-0000-0000-0000000006a2', 'admin'),
  ('00000000-0000-0000-0000-00000000060b', '00000000-0000-0000-0000-0000000006b1', 'owner');
insert into public.invitations (id, organization_id, email, role, invited_by, token_hash, expires_at, accepted_at, revoked_at) values
  ('00000000-0000-0000-0000-0000000006e1', '00000000-0000-0000-0000-00000000060a', ('acc-' || current_setting('test.run') || '@test.local'), 'member',
   '00000000-0000-0000-0000-0000000006a1', repeat('1', 64), now() + interval '1 day', now(), null),
  ('00000000-0000-0000-0000-0000000006e2', '00000000-0000-0000-0000-00000000060a', ('pend-' || current_setting('test.run') || '@test.local'), 'member',
   '00000000-0000-0000-0000-0000000006a1', repeat('2', 64), now() + interval '1 day', null, null),
  ('00000000-0000-0000-0000-0000000006e3', '00000000-0000-0000-0000-00000000060a', ('rev-' || current_setting('test.run') || '@test.local'), 'member',
   '00000000-0000-0000-0000-0000000006a1', repeat('3', 64), now() + interval '1 day', null, now());

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000006a2","role":"authenticated"}';

-- Cross-tenant attach.
select throws_ok($$insert into public.memberships (organization_id, user_id, role) values
  ('00000000-0000-0000-0000-00000000060a', '00000000-0000-0000-0000-0000000006b1', 'member')$$,
  '42501', null, 'admin cannot attach a user from another org');
select is((select count(*)::int from public.profiles where user_id = '00000000-0000-0000-0000-0000000006b1'), 0,
  'the other org user profile stays invisible');

-- Invitation tampering.
select throws_ok($$update public.invitations set accepted_at = null where id = '00000000-0000-0000-0000-0000000006e1'$$,
  '42501', null, 'admin cannot un-accept an invitation');
select throws_ok($$update public.invitations set token_hash = repeat('9', 64) where id = '00000000-0000-0000-0000-0000000006e2'$$,
  '42501', null, 'admin cannot replace a token hash');
select throws_ok($$update public.invitations set expires_at = now() + interval '1 year' where id = '00000000-0000-0000-0000-0000000006e2'$$,
  '42501', null, 'admin cannot extend an invitation');
select throws_ok($$update public.invitations set revoked_at = null where id = '00000000-0000-0000-0000-0000000006e3'$$,
  '42501', null, 'admin cannot revive a revoked invitation');
select lives_ok($$update public.invitations set revoked_at = now() where id = '00000000-0000-0000-0000-0000000006e2'$$,
  'admin can revoke a pending invitation');
select throws_ok($$insert into public.invitations (organization_id, email, role, invited_by, token_hash, expires_at) values
  ('00000000-0000-0000-0000-00000000060a', ('f-' || current_setting('test.run') || '@test.local'), 'member', '00000000-0000-0000-0000-0000000006a1',
   repeat('4', 64), now() + interval '1 day')$$,
  '42501', null, 'admin cannot attribute an invitation to someone else');
select throws_ok($$insert into public.invitations (organization_id, email, role, invited_by, token_hash, expires_at, accepted_at) values
  ('00000000-0000-0000-0000-00000000060a', ('g-' || current_setting('test.run') || '@test.local'), 'member', '00000000-0000-0000-0000-0000000006a2',
   repeat('5', 64), now() + interval '1 day', now())$$,
  '42501', null, 'admin cannot insert a pre-accepted invitation');
select throws_ok($$insert into public.invitations (organization_id, email, role, invited_by, token_hash, expires_at) values
  ('00000000-0000-0000-0000-00000000060a', ('h-' || current_setting('test.run') || '@test.local'), 'member', '00000000-0000-0000-0000-0000000006a2',
   repeat('6', 64), now() + interval '10 years')$$,
  '42501', null, 'admin cannot create a long-lived invitation');
select lives_ok($$insert into public.invitations (organization_id, email, role, invited_by, token_hash, expires_at) values
  ('00000000-0000-0000-0000-00000000060a', ('i-' || current_setting('test.run') || '@test.local'), 'member', '00000000-0000-0000-0000-0000000006a2',
   repeat('7', 64), now() + interval '7 days')$$,
  'admin can create a normal pending invitation');

reset role;
select is(has_sequence_privilege('authenticated', 'public.audit_log_id_seq', 'usage'), false,
  'authenticated has no privileges on the audit_log sequence');

select * from finish();
rollback;
