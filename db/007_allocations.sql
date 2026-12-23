-- Matching verified slips to invoices.  Run after 004_invoices.sql and 005_payments.sql.
begin;

create type draft_status as enum ('DRAFT','CONFIRMED','KEYED','REJECTED','CANCELLED');

-- One proposal per slip: these invoices, these amounts.
--
-- Nothing here changes a balance in Vansale. It is a proposal a person
-- approves, and then a record of what was keyed. Keeping the proposal separate
-- from the act is what makes it safe to automate the act later.
create table allocation_drafts (
  id            bigserial primary key,
  slip_id       bigint      not null unique references payment_slips(id) on delete cascade,
  company_id    bigint      not null references fleet_companies(id) on delete restrict,
  amount        numeric(14,2) not null,
  allocated     numeric(14,2) not null default 0,
  remainder     numeric(14,2) not null default 0,
  mode          alloc_mode  not null,
  status        draft_status not null default 'DRAFT',
  note          text,
  created_at    timestamptz not null default now(),
  confirmed_by  text,
  confirmed_at  timestamptz,
  keyed_by      text,
  keyed_at      timestamptz,
  vansale_receipt_no text
);
create index allocation_drafts_status_idx on allocation_drafts (status, created_at desc);
create index allocation_drafts_company_idx on allocation_drafts (company_id);

create table allocation_lines (
  id                 bigserial primary key,
  draft_id           bigint not null references allocation_drafts(id) on delete cascade,
  document_no        text   not null,
  amount             numeric(14,2) not null check (amount > 0),
  outstanding_before numeric(14,2) not null,
  partial            boolean not null default false,
  unique (draft_id, document_no)
);
create index allocation_lines_draft_idx on allocation_lines (draft_id);

-- Tie provisional credit to the slip that caused it, so reversing is exact.
alter table provisional_credits add column if not exists slip_id bigint references payment_slips(id) on delete set null;
alter table provisional_credits add column if not exists draft_id bigint references allocation_drafts(id) on delete set null;
create unique index if not exists provisional_one_per_slip on provisional_credits (slip_id) where slip_id is not null;

create view allocation_view as
select
  d.*,
  c.name as company_name,
  c.vansale_customer_code,
  s.trans_ref,
  s.slip_datetime,
  s.verifier,
  (select count(*) from allocation_lines l where l.draft_id = d.id) as line_count,
  (select coalesce(sum(p.amount), 0) from provisional_credits p
   where p.draft_id = d.id and p.reversed_at is null)               as provisional_open
from allocation_drafts d
join fleet_companies c on c.id = d.company_id
join payment_slips  s on s.id = d.slip_id;

commit;
