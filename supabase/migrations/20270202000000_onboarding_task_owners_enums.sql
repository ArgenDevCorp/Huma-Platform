-- Onboarding task follow-up (docs/modules/onboarding.md): enum values only (a value added by
-- `alter type ... add value` cannot be used in the same transaction). The objects that use them
-- are in 20270202000100.
alter type public.email_kind add value if not exists 'onboarding_task_assigned';
alter type public.email_automation_type add value if not exists 'onboarding_task_assigned';
