-- B5: mail kinds for survey invitations and reminders (docs/B5-DESIGN.md section 2).
-- Separate migration: a new enum value cannot be used in the transaction that adds it.
alter type public.email_kind add value if not exists 'survey_invitation';
alter type public.email_kind add value if not exists 'survey_reminder';
