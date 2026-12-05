-- B13 part B (onboarding buddy): new enum values (docs/plan/B13-personas.md, decisions 6 to 10).
-- Separate migration: a new enum value cannot be used in the transaction that adds it.
alter type public.email_automation_type add value if not exists 'onboarding_buddy_reminder';
alter type public.email_kind add value if not exists 'buddy_assigned';
alter type public.email_kind add value if not exists 'buddy_reminder';
-- Company-level files (buddy kit), outside any employee record.
alter type public.file_area add value if not exists 'org_resources';
alter type public.lifecycle_event_type add value if not exists 'buddy_changed';
