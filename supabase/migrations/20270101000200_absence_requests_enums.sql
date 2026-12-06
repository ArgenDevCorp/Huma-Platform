-- B14 part B: enum values (separate from the migration that uses them).
alter type public.email_kind add value if not exists 'absence_request_pending';
alter type public.email_kind add value if not exists 'absence_request_reminder';
alter type public.email_kind add value if not exists 'absence_request_decided';
alter type public.email_kind add value if not exists 'absence_notice';
alter type public.email_kind add value if not exists 'absence_cancelled';
alter type public.org_notification_kind add value if not exists 'absence_request_hr';
alter type public.org_notification_kind add value if not exists 'absence_notice';
