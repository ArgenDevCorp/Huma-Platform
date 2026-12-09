-- Missing grants continue to mean none. Existing membership rows and invitations stay intact.
create or replace function private.matrix_modules()
returns public.app_module[]
language sql immutable set search_path = ''
as $$
  select array['home', 'onboarding', 'payroll', 'records', 'documents', 'payslips', 'offboarding',
               'calendar', 'analytics', 'surveys', 'templates', 'absences', 'recruiting']::public.app_module[];
$$;

create or replace function private.valid_permission_matrix(p jsonb)
returns boolean
language sql immutable set search_path = ''
as $$
  select p is not null
    and jsonb_typeof(p) = 'object'
    and not exists (
      select 1 from jsonb_each(p) as j
      where j.key not in ('home', 'onboarding', 'payroll', 'records', 'documents', 'payslips', 'offboarding',
                          'calendar', 'analytics', 'surveys', 'templates', 'absences', 'recruiting')
        or jsonb_typeof(j.value) <> 'string'
        or (j.value #>> '{}') not in ('none', 'view', 'edit')
    );
$$;
