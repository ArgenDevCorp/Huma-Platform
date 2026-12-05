-- B10 A3: own limits on login, password reset and invitation acceptance.
--
-- The counters reuse private.rate_limits through public.consume_rate_limit (B4). This adds the
-- read-only twin: the server asks "has this email / IP already failed 3 times?" (to decide
-- whether Turnstile is required) without counting a hit. Same validation as consume: buckets
-- start with "pub:" so they never read internal buckets. Service role only.
create or replace function public.peek_rate_limit(p_bucket text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_bucket is null or p_bucket !~ '^pub:' or length(p_bucket) > 200
     or p_max is null or p_max < 1 or p_window_seconds is null or p_window_seconds not between 1 and 86400 then
    raise exception 'invalid rate limit' using errcode = '22023';
  end if;
  return private.rate_limit_peek(p_bucket, p_max, p_window_seconds);
end;
$$;

revoke all on function public.peek_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.peek_rate_limit(text, integer, integer) to service_role;
