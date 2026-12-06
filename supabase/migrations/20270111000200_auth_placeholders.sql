-- B21 T6 (decision 20): users pre-created without password before an OAuth acceptance.
--
-- No table: the mark lives on the user itself (raw_app_meta_data.huma_placeholder = true, which
-- only the secret key writes). Two service_role functions read auth.users, like
-- list_org_members does. "Without access" = no membership in any state and no employee portal
-- account (B14), so the janitor never deletes portal employees or suspended members.

create or replace function public.auth_stale_placeholders(p_limit integer)
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select u.id
  from auth.users u
  where u.raw_app_meta_data ->> 'huma_placeholder' = 'true'
    and u.created_at < now() - interval '24 hours'
    and not exists (select 1 from public.memberships m where m.user_id = u.id)
    and not exists (select 1 from public.employee_accounts a where a.user_id = u.id)
  order by u.created_at
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;

-- Only a placeholder nobody has signed in to: once the mailbox owner completed a provider
-- sign-in (identity linked, last_sign_in_at set) and the callback failed before the claim, the
-- account carries that person's identity and the password acceptance must not give it a password
-- chosen by whoever holds the invitation link (pre-takeover, decision 21 bis). That person accepts
-- with the provider button instead (existing_account_password says so).
create or replace function public.auth_placeholder_for_email(p_email extensions.citext)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select u.id
  from auth.users u
  where p_email is not null
    and lower(u.email) = lower(p_email::text)
    and u.raw_app_meta_data ->> 'huma_placeholder' = 'true'
    and u.last_sign_in_at is null
    and not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider <> 'email')
    and not exists (select 1 from public.memberships m where m.user_id = u.id)
    and not exists (select 1 from public.employee_accounts a where a.user_id = u.id)
  limit 1;
$$;

revoke all on function public.auth_stale_placeholders(integer) from public, anon, authenticated;
revoke all on function public.auth_placeholder_for_email(extensions.citext) from public, anon, authenticated;
grant execute on function public.auth_stale_placeholders(integer) to service_role;
grant execute on function public.auth_placeholder_for_email(extensions.citext) to service_role;
