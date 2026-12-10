-- ATS deferred items: the public-apply abuse pause alerts owners and admins in the app and by
-- mail. New enum values are committed before the migration that uses them.
alter type public.org_notification_kind add value if not exists 'recruiting_apply_paused';
alter type public.email_kind add value if not exists 'recruiting_apply_paused';
