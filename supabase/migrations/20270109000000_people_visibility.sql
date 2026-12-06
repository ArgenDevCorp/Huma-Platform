-- B22, decision 13 (docs/plan/B22-unificacion-legajo-nomina.md): exit type, reason and rehire
-- eligibility stop being readable with records:view alone. employee_roster is security_invoker,
-- so for those callers its exit_type, exit_reason, rehire_eligible and exit_status become null.
-- Rollback: a new migration recreating the policy with records:view (20261205000000_people.sql).
drop policy exit_details_select on public.exit_details;
create policy exit_details_select on public.exit_details for select to authenticated
  using (
    (select private.can_access(organization_id, 'payroll', 'view'))
    or (select private.can_access(organization_id, 'offboarding', 'view'))
    or (select private.can_access(organization_id, 'analytics', 'view'))
  );
