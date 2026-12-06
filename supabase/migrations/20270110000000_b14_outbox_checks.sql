-- B14 part B: email_outbox link checks with the approval link (decision 19).
--
-- Ordering rule (docs/plan/README.md): the last migration that recreated these two checks is
-- 20270107000100_onboarding_pulses.sql (B20), later than B14's range. This one goes after every
-- migration in develop and keeps B20's values plus 'absence_action_links' / 'absence_action'.
-- A later block that recreates them starts from this list.
alter table public.email_outbox drop constraint email_outbox_link_table_check;
alter table public.email_outbox add constraint email_outbox_link_table_check
  check (link_table in ('invitations', 'preboarding_links', 'survey_invitations', 'signature_links',
    'onboarding_buddy_links', 'portal_invitations', 'onboarding_pulse_invitations', 'absence_action_links'));
alter table public.email_outbox drop constraint email_outbox_link_purpose_check;
alter table public.email_outbox add constraint email_outbox_link_purpose_check
  check (link_purpose in ('invitation', 'preboarding', 'survey', 'signature', 'buddy_kit', 'portal_invite', 'pulse',
    'absence_action'));
