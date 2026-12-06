-- B16: enum values for document templates (docs/plan/B16-documentos-pdf-firma.md, docs/B16-DESIGN.md).
-- Enum values cannot be used in the transaction that adds them, so they live in their own file.
alter type public.employee_file_source add value if not exists 'generated';
alter type public.email_kind add value if not exists 'template_test';

create type public.template_block_kind as enum ('signature', 'legal_footer', 'header', 'custom');
create type public.doc_generation_mode as enum ('save', 'sign');
create type public.doc_generation_job_status as enum ('open', 'done', 'cancelled');
create type public.doc_generation_item_status as enum ('pending', 'generated', 'sent', 'failed', 'skipped');
