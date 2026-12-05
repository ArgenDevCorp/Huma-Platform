-- B6: employee acknowledgement with HUMA's own electronic signature (docs/B6-DESIGN.md §2.1).
-- Separate migration: a new enum value cannot be used in the transaction that adds it.
alter type public.document_recipient_status add value if not exists 'declined';
alter type public.document_recipient_status add value if not exists 'signed_offline';
alter type public.employee_file_source add value if not exists 'signature_evidence';
alter type public.employee_file_source add value if not exists 'signature_offline';
alter type public.email_kind add value if not exists 'signature_request';
alter type public.email_kind add value if not exists 'signature_reminder';
alter type public.email_kind add value if not exists 'signature_otp';
alter type public.email_kind add value if not exists 'signature_receipt';
alter type public.org_notification_kind add value if not exists 'document_signed';
alter type public.org_notification_kind add value if not exists 'document_declined';

create type public.signature_event_type as enum (
  'link_issued', 'request_sent', 'reminded', 'document_viewed', 'otp_sent', 'otp_failed',
  'otp_locked', 'otp_verified', 'signed', 'declined', 'cancelled', 'evidence_stored',
  'signed_offline', 'link_revoked');
