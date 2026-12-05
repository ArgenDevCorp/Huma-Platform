-- B10 A3: counters behind the login / password reset / invitation limits. The server counts
-- with public.consume_rate_limit and asks "already over N failures?" with
-- public.peek_rate_limit, which must never count a hit. Both are service role only.
begin;

create extension if not exists pgtap with schema extensions;

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

create or replace function pg_temp.as_role(r text) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('role', r)::text, true);
  execute format('set local role %I', r);
end $$;

select plan(14);

-- Grants: nobody but the service role.
select ok(not has_function_privilege('anon', 'public.peek_rate_limit(text, integer, integer)', 'execute'),
  'anon cannot execute peek_rate_limit');
select ok(not has_function_privilege('authenticated', 'public.peek_rate_limit(text, integer, integer)', 'execute'),
  'authenticated cannot execute peek_rate_limit');
select ok(has_function_privilege('service_role', 'public.peek_rate_limit(text, integer, integer)', 'execute'),
  'service_role can execute peek_rate_limit');

select pg_temp.as_role('anon');
select throws_ok($$select public.peek_rate_limit('pub:x', 1, 60)$$, '42501', null, 'anon call is rejected');
select pg_temp.as_role('authenticated');
select throws_ok($$select public.peek_rate_limit('pub:x', 1, 60)$$, '42501', null, 'authenticated call is rejected');

select pg_temp.as_role('service_role');

-- Validation: same rules as consume_rate_limit.
select throws_ok($$select public.peek_rate_limit('pb:resolve:ip:x', 3, 900)$$, '22023', null,
  'only pub: buckets can be read');
select throws_ok($$select public.peek_rate_limit('pub:x', 0, 900)$$, '22023', null, 'max must be positive');
select throws_ok($$select public.peek_rate_limit('pub:x', 3, 86401)$$, '22023', null, 'window up to one day');
select throws_ok(format($$select public.peek_rate_limit(%L, 3, 900)$$, 'pub:' || repeat('x', 200)), '22023', null,
  'bucket length is capped');

-- Failure counter as the login uses it: 3 failures (counted with a high max) flip the peek
-- with max 3, and peeking does not count.
select is(public.peek_rate_limit('pub:login-fail:86400:e-' || current_setting('test.run'), 3, 86400), true,
  'no failures yet: under the threshold');
select is((select bool_and(public.consume_rate_limit('pub:login-fail:86400:e-' || current_setting('test.run'), 1000, 86400))
  from generate_series(1, 2)), true, 'two failures counted');
select is((select bool_and(public.peek_rate_limit('pub:login-fail:86400:e-' || current_setting('test.run'), 3, 86400))
  from generate_series(1, 5)), true, 'peeking many times does not count');
select public.consume_rate_limit('pub:login-fail:86400:e-' || current_setting('test.run'), 1000, 86400);
select is(public.peek_rate_limit('pub:login-fail:86400:e-' || current_setting('test.run'), 3, 86400), false,
  'third failure reaches the captcha threshold');
select is(public.peek_rate_limit('pub:login-fail:86400:other-' || current_setting('test.run'), 3, 86400), true,
  'buckets are independent');

select * from finish();
rollback;
