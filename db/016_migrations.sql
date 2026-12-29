-- Which migrations this database has actually had run.
--
-- Three times now a page has gone live and crashed because the code was
-- deployed and nobody had pressed the button at /setup. Guarding each new
-- page one at a time treats the symptom; the real problem is that the app
-- could not tell whether its own database was up to date. Now it can.
begin;

create table if not exists schema_migrations (
  file       text primary key,
  applied_at timestamptz not null default now(),
  applied_by text
);

-- Databases that pre-date this table have already had everything up to here
-- run, or they could not be reading this file. Recording them keeps the first
-- check after an upgrade from claiming the whole history is missing.
insert into schema_migrations (file, applied_by) values
  ('001_schema.sql','backfill'), ('003_auth.sql','backfill'),
  ('004_invoices.sql','backfill'), ('005_payments.sql','backfill'),
  ('007_allocations.sql','backfill'), ('008_fix_available.sql','backfill'),
  ('009_forecourt.sql','backfill'), ('011_portal.sql','backfill'),
  ('013_payment_intents.sql','backfill'), ('014_worker.sql','backfill'),
  ('015_express.sql','backfill'), ('010_seed_pumps.sql','backfill'),
  ('016_migrations.sql','backfill')
on conflict (file) do nothing;

commit;
