-- B13 part D (absences): new enum values (docs/plan/B13-personas.md, decisions 17 and 20).
-- Separate migration: a new enum value cannot be used in the transaction that adds it.
alter type public.app_module add value if not exists 'absences';
alter type public.employee_file_source add value if not exists 'absence';
