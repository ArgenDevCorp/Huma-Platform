-- B15 T1: enum values used by the payslips block. Separate migration: a value added with
-- `alter type ... add value` cannot be used in the same transaction.

alter type public.app_module add value if not exists 'payslips';
alter type public.file_area add value if not exists 'payslips';
alter type public.email_kind add value if not exists 'payslip_escalation';
alter type public.org_notification_kind add value if not exists 'payslip_batch_sent';

-- Generic document batch (owner: B15). `generated` is reserved for the signature sends of B16.
create type public.document_batch_kind as enum ('payslip', 'generated');
create type public.payslip_batch_kind as enum ('monthly', 'sac', 'vacation', 'final', 'bonus', 'other');
create type public.payslip_batch_status as enum ('draft', 'sending', 'sent', 'cancelled');
create type public.payslip_source_kind as enum ('split_pdf', 'zip', 'files');
create type public.payslip_item_status as enum ('ready', 'dispatched', 'failed', 'replaced', 'voided');
create type public.payslip_match_method as enum ('cuil_confirmed', 'cuil_dni', 'file_number', 'manual');
