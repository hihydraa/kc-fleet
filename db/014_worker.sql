-- The bot's side of the fence.
--
-- Everything the worker may do is decided here, in the database, not in the
-- worker's own configuration. A bot that decides for itself whether it is
-- allowed to write is a bot nobody can stop without a deploy.
begin;

do $$ begin
  create type job_kind as enum ('PULL_INVOICES','PULL_CREDIT','KEY_RECEIPT');
exception when duplicate_object then null; end $$;

do $$ begin
  -- NEEDS_CHECK is deliberately separate from FAILED. A KEY_RECEIPT job whose
  -- worker died mid-form may or may not have saved a receipt in Vansale. Those
  -- two cases are indistinguishable from here, so the job is never retried
  -- automatically; a person goes and looks.
  create type job_status as enum ('QUEUED','CLAIMED','DONE','FAILED','NEEDS_CHECK');
exception when duplicate_object then null; end $$;

create table if not exists system_settings (
  key        text primary key,
  value      text not null,
  updated_by text,
  updated_at timestamptz not null default now()
);

-- Starts switched on but in SHADOW: the worker reads, proposes, and writes
-- nothing to Vansale until somebody deliberately moves it to LIVE.
insert into system_settings (key, value, updated_by) values
  ('worker_enabled', 'on',     'install'),
  ('worker_mode',    'SHADOW', 'install')
on conflict (key) do nothing;

create table if not exists vansale_jobs (
  id          bigserial primary key,
  kind        job_kind   not null,
  draft_id    bigint     references allocation_drafts(id) on delete cascade,
  status      job_status not null default 'QUEUED',
  attempts    int        not null default 0,
  claimed_by  text,
  claimed_at  timestamptz,
  lease_until timestamptz,
  -- what the bot did, or in shadow mode what it would have done
  result      jsonb,
  error       text,
  created_at  timestamptz not null default now(),
  finished_at timestamptz
);

-- The index that stops one payment being keyed into Vansale twice. Business
-- rule, not performance: a second live job for the same draft cannot exist.
create unique index if not exists vansale_jobs_one_per_draft
  on vansale_jobs (draft_id)
  where draft_id is not null and status in ('QUEUED','CLAIMED');

create index if not exists vansale_jobs_ready
  on vansale_jobs (kind, status, created_at);

create table if not exists worker_runs (
  id          bigserial primary key,
  worker      text        not null,
  kind        job_kind,
  ok          boolean,
  note        text,
  detail      jsonb,
  started_at  timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists worker_runs_recent on worker_runs (started_at desc);

-- What the bot proposed beside what the person actually keyed. This is the
-- whole point of shadow mode: agreement over a fortnight is the evidence for
-- switching it to LIVE, and a disagreement is a bug found before it cost
-- anything.
create or replace view shadow_compare as
select j.id                            as job_id,
       d.id                            as draft_id,
       c.name                          as company_name,
       d.amount                        as draft_amount,
       j.result ->> 'wouldReceiptFor'  as bot_amount,
       j.result ->> 'wouldInvoices'    as bot_invoices,
       d.vansale_receipt_no            as human_receipt_no,
       d.keyed_by, d.keyed_at, j.created_at,
       (j.result ->> 'wouldReceiptFor')::numeric is not distinct from d.amount as amount_agrees
from vansale_jobs j
join allocation_drafts d on d.id = j.draft_id
join fleet_companies c   on c.id = d.company_id
where j.kind = 'KEY_RECEIPT' and j.result ? 'shadow'
order by j.created_at desc;

commit;
