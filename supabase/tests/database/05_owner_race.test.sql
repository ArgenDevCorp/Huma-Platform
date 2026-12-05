-- Two owners demoting each other in concurrent transactions must not leave the
-- organization without an owner. Needs real concurrency, so the fixture is committed
-- through dblink connections and removed at the end.
begin;

create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;

-- dblink must authenticate with a password, so connect over the container network
-- address (scram) rather than loopback (trust). Local stack credentials only.
create function pg_temp.connstr() returns text language sql as $$
  select format('host=%s port=%s dbname=postgres user=postgres password=postgres',
    host(inet_server_addr()), inet_server_port());
$$;

select plan(3);

select extensions.dblink_connect('setup', pg_temp.connstr());
-- Committed through dblink (the race needs real sessions), so mails and slug are unique per
-- run and the rows are removed by id below. Leftovers from an aborted earlier run:
select extensions.dblink_exec('setup', $sql$
  delete from public.organizations where id = '00000000-0000-0000-0000-00000000e0c0';
  delete from auth.users where id in
    ('00000000-0000-0000-0000-00000000e0a1', '00000000-0000-0000-0000-00000000e0b1');
$sql$);
select extensions.dblink_exec('setup', $sql$
  insert into auth.users (id, email, aud, role) values
    ('00000000-0000-0000-0000-00000000e0a1', 'race-a-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12) || '@test.local', 'authenticated', 'authenticated'),
    ('00000000-0000-0000-0000-00000000e0b1', 'race-b-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12) || '@test.local', 'authenticated', 'authenticated');
  insert into public.organizations (id, name, slug)
    values ('00000000-0000-0000-0000-00000000e0c0', 'Race', 'race-test-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  insert into public.memberships (organization_id, user_id, role) values
    ('00000000-0000-0000-0000-00000000e0c0', '00000000-0000-0000-0000-00000000e0a1', 'owner'),
    ('00000000-0000-0000-0000-00000000e0c0', '00000000-0000-0000-0000-00000000e0b1', 'owner');
$sql$);

-- Session A: owner A demotes owner B and keeps the transaction open.
select extensions.dblink_connect('a', pg_temp.connstr());
select extensions.dblink_exec('a', $sql$
  begin;
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000e0a1","role":"authenticated"}';
  update public.memberships set role = 'admin'
    where user_id = '00000000-0000-0000-0000-00000000e0b1';
$sql$);

-- Session B: owner B demotes owner A concurrently (blocks on the org lock).
select extensions.dblink_connect('b', pg_temp.connstr());
select extensions.dblink_exec('b', $sql$
  begin;
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000e0b1","role":"authenticated"}';
$sql$);
select extensions.dblink_send_query('b', $sql$
  update public.memberships set role = 'admin'
    where user_id = '00000000-0000-0000-0000-00000000e0a1'
$sql$);
select pg_sleep(0.5);
select extensions.dblink_exec('a', 'commit');

select is(
  (select count(*) from extensions.dblink_get_result('b', false) as r(x text)),
  0::bigint,
  'concurrent demotion of the other owner fails'
);
select is(
  extensions.dblink_error_message('b') ~ 'at least one active owner',
  true,
  'the second transaction is rejected by the last-owner rule'
);
select count(*) from extensions.dblink_get_result('b', false) as r(x text); -- drain
select extensions.dblink_exec('b', 'rollback');

select is(
  (select n from extensions.dblink('setup', $sql$
     select count(*) from public.memberships
     where organization_id = '00000000-0000-0000-0000-00000000e0c0'
       and role = 'owner' and status = 'active'
   $sql$) as r(n bigint)),
  1::bigint,
  'the organization keeps exactly one active owner'
);

select extensions.dblink_exec('setup', $sql$
  delete from public.organizations where id = '00000000-0000-0000-0000-00000000e0c0';
  delete from auth.users where id in
    ('00000000-0000-0000-0000-00000000e0a1', '00000000-0000-0000-0000-00000000e0b1');
$sql$);
select extensions.dblink_disconnect('a');
select extensions.dblink_disconnect('b');
select extensions.dblink_disconnect('setup');

select * from finish();
rollback;
