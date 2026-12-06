-- B21 T2b: security mails queued without organization (auth_enqueue_security_mail).
begin;

create extension if not exists pgtap with schema extensions;

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000021a1a1', 'sec-' || current_setting('test.run') || '@example.com', 'authenticated', 'authenticated', '{}');

select plan(8);

select ok(not has_function_privilege('anon', 'public.auth_enqueue_security_mail(public.email_kind, uuid, jsonb, text)', 'execute'), 'anon cannot enqueue');
select ok(not has_function_privilege('authenticated', 'public.auth_enqueue_security_mail(public.email_kind, uuid, jsonb, text)', 'execute'), 'authenticated cannot enqueue');

select throws_ok($$ select public.auth_enqueue_security_mail('lead_notification', '00000000-0000-0000-0000-00000021a1a1', '{}', 'k1') $$,
  '22023', 'invalid_kind', 'a non-security kind is rejected');

select isnt(public.auth_enqueue_security_mail('security_passkey_added', '00000000-0000-0000-0000-00000021a1a1',
  '{"passkeyName": "Notebook", "ip": "1.2.3.4"}', 'pk-' || current_setting('test.run')), null, 'queued');
select is(public.auth_enqueue_security_mail('security_passkey_added', '00000000-0000-0000-0000-00000021a1a1',
  '{"passkeyName": "Notebook"}', 'pk-' || current_setting('test.run')),
  (select id from public.email_outbox where idempotency_key = 'security:pk-' || current_setting('test.run')), 'idempotent');
select is((select count(*)::int from public.email_outbox where idempotency_key = 'security:pk-' || current_setting('test.run')), 1, 'one row');
select is((select params from public.email_outbox where idempotency_key = 'security:pk-' || current_setting('test.run')),
  '{"passkeyName": "Notebook"}'::jsonb, 'only the passkey name is kept in params');
select is((select organization_id is null and recipient_type = 'member' from public.email_outbox
  where idempotency_key = 'security:pk-' || current_setting('test.run')), true, 'system mail to the member, no organization');

select * from finish();
rollback;
