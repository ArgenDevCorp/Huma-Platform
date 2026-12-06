-- B14 part A: enum values used by 20270101000100_employee_portal.sql (separate migration: a new
-- enum value cannot be used in the same transaction that adds it).
alter type public.email_kind add value if not exists 'portal_invitation';
