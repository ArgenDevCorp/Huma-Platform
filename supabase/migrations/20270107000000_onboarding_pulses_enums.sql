-- B20: enum values only (a value added by `alter type ... add value` cannot be used in the same
-- transaction). The objects that use them are in 20270107000100 and 20270107000200.
alter type public.email_kind add value if not exists 'onboarding_pulse';
alter type public.email_kind add value if not exists 'onboarding_pulse_reminder';
alter type public.email_kind add value if not exists 'onboarding_help_requested';
alter type public.email_kind add value if not exists 'onboarding_digest';
alter type public.org_notification_kind add value if not exists 'onboarding_attention';
alter type public.leader_milestone add value if not exists 'onboarding_check_in';
