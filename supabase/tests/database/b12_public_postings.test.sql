begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into public.organizations (id, name, slug) values
('10000000-0000-0000-0000-0000000b1221', 'Portal North', 'b12-pub-north'),
('10000000-0000-0000-0000-0000000b1222', 'Portal South', 'b12-pub-south');
insert into private.recruiting_settings (organization_id, enabled, public_careers_enabled) values
('10000000-0000-0000-0000-0000000b1221', true, true),
('10000000-0000-0000-0000-0000000b1222', true, false);
insert into public.recruiting_jobs (id, organization_id, title, status) values
('40000000-0000-0000-0000-0000000b1221', '10000000-0000-0000-0000-0000000b1221', 'Internal 1', 'open'),
('40000000-0000-0000-0000-0000000b1222', '10000000-0000-0000-0000-0000000b1221', 'Internal 2', 'paused'),
('40000000-0000-0000-0000-0000000b1223', '10000000-0000-0000-0000-0000000b1221', 'Internal 3', 'open'),
('40000000-0000-0000-0000-0000000b1224', '10000000-0000-0000-0000-0000000b1221', 'Internal 4', 'open'),
('40000000-0000-0000-0000-0000000b1225', '10000000-0000-0000-0000-0000000b1222', 'Internal 5', 'open');
insert into public.recruiting_job_postings (organization_id, job_id, slug, title, description, published, published_at, closes_at)
select j.organization_id, j.id, specs.slug, specs.title, 'Public copy', specs.published,
       now() - interval '2 days', specs.closes_at
from (values
  ('40000000-0000-0000-0000-0000000b1221'::uuid,'active','Public title',true,null::timestamptz),
  ('40000000-0000-0000-0000-0000000b1222'::uuid,'paused','Paused title',true,null::timestamptz),
  ('40000000-0000-0000-0000-0000000b1223'::uuid,'expired','Expired title',true,now()-interval '1 day'),
  ('40000000-0000-0000-0000-0000000b1224'::uuid,'draft','Draft title',false,null::timestamptz),
  ('40000000-0000-0000-0000-0000000b1225'::uuid,'active','Disabled title',true,null::timestamptz)
) specs(id,slug,title,published,closes_at) join public.recruiting_jobs j using (id);

select ok(not has_table_privilege('anon', 'public.recruiting_job_postings', 'SELECT'), 'anonymous role cannot read posting table');
select ok(not has_function_privilege('anon', 'public.recruiting_public_postings(text,text)', 'EXECUTE'), 'only server can query projection');
set local role service_role;
select is((select count(*)::integer from public.recruiting_public_postings('b12-pub-north')), 1, 'only live posting listed');
select is((select title from public.recruiting_public_postings('b12-pub-north', 'active')), 'Public title', 'title is public snapshot');
select is((select description from public.recruiting_public_postings('b12-pub-north')), null::text, 'list omits description');
select is((select description from public.recruiting_public_postings('b12-pub-north', 'active')), 'Public copy', 'detail includes approved copy');
select is((select count(*)::integer from public.recruiting_public_postings('b12-pub-north', 'expired')), 0, 'expired detail is hidden');
select is((select count(*)::integer from public.recruiting_public_postings('b12-pub-north', 'draft')), 0, 'draft detail is hidden');
select is((select count(*)::integer from public.recruiting_public_postings('b12-pub-north', 'paused')), 0, 'paused job immediately disappears');
select is((select count(*)::integer from public.recruiting_public_postings('b12-pub-south', 'active')), 0, 'public flag defaults to unavailable');

select * from finish();
rollback;
