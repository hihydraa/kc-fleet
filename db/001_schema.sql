-- KC Fleet — F0 master data schema
-- Postgres 14+.  Run once:  psql "$POSTGRES_URL" -f db/001_schema.sql

begin;

create type alloc_mode     as enum ('AUTO','CONFIRM','MANUAL');
create type vehicle_status as enum ('ACTIVE','INACTIVE');

-- ---------------------------------------------------------------- companies
-- One row per fleet credit customer.  vansale_customer_code is the join key to
-- POS Vansale and is the ONLY thing that ties this database to the real ledger.
create table fleet_companies (
  id                    bigserial primary key,
  vansale_customer_code text        not null unique,
  name                  text        not null,
  allocation_mode       alloc_mode  not null default 'CONFIRM',
  credit_limit          numeric(14,2) not null default 0,   -- fallback only; Vansale wins
  credit_term_days      int         not null default 0,
  warn_threshold_pct    int         not null default 10,     -- amber below this % of limit
  contact_name          text,
  contact_phone         text,
  active                boolean     not null default true,
  note                  text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

-- ----------------------------------------------------------------- vehicles
create table vehicles (
  id           bigserial primary key,
  company_id   bigint         not null references fleet_companies(id) on delete restrict,
  plate        text           not null,
  vehicle_type text,
  status       vehicle_status not null default 'ACTIVE',
  note         text,
  created_at   timestamptz    not null default now(),
  unique (company_id, plate)
);
create index vehicles_company_idx on vehicles (company_id);

-- ------------------------------------------------------------- vehicle tags
-- A tag is bound to a vehicle, never merged into it: a tag can be replaced
-- (damaged, re-stuck, swapped) without losing who carried what and when.
-- tid  = factory-burned, unclonable -> the real identity
-- epc  = what we wrote and locked  -> human readable
create table vehicle_tags (
  id            bigserial primary key,
  vehicle_id    bigint      not null references vehicles(id) on delete restrict,
  tid           text        not null,
  epc           text        not null,
  bound_at      timestamptz not null default now(),
  unbound_at    timestamptz,
  unbind_reason text,
  created_by    text
);
create unique index vehicle_tags_tid_live on vehicle_tags (tid)        where unbound_at is null;
create unique index vehicle_tags_epc_live on vehicle_tags (epc)        where unbound_at is null;
create unique index vehicle_tags_one_live on vehicle_tags (vehicle_id) where unbound_at is null;
create index vehicle_tags_tid_all on vehicle_tags (tid);

-- ------------------------------------------------- credit snapshots (cache)
-- Append-only copies of what Vansale said.  NOT the source of truth: every row
-- carries captured_at so a stale reading can never be mistaken for a live one.
create table vansale_credit_snapshots (
  id               bigserial primary key,
  company_id       bigint        not null references fleet_companies(id) on delete cascade,
  credit_limit     numeric(14,2) not null,
  credit_remaining numeric(14,2) not null,
  overdue_amount   numeric(14,2) not null default 0,
  overdue_days     int           not null default 0,
  source           text          not null default 'csv',
  captured_at      timestamptz   not null default now()
);
create index vansale_snap_latest_idx on vansale_credit_snapshots (company_id, captured_at desc);

-- -------------------------------------------------------- provisional credit
-- Credit handed out on a verified slip, before the receipt exists in Vansale.
-- Reversed when the real receipt lands, which is when Vansale's own remaining
-- figure already reflects the payment.
create table provisional_credits (
  id             bigserial primary key,
  company_id     bigint        not null references fleet_companies(id) on delete cascade,
  amount         numeric(14,2) not null check (amount > 0),
  slip_reference text,
  issued_at      timestamptz   not null default now(),
  reversed_at    timestamptz,
  reverse_reason text
);
create index provisional_live_idx on provisional_credits (company_id) where reversed_at is null;

-- ---------------------------------------------------------------- audit log
create table audit_log (
  id        bigserial primary key,
  actor     text        not null default 'system',
  action    text        not null,
  entity    text        not null,
  entity_id text,
  before    jsonb,
  after     jsonb,
  at        timestamptz not null default now()
);
create index audit_entity_idx on audit_log (entity, entity_id, at desc);

-- ------------------------------------------------------------------- views
create view company_credit_base as
select
  c.id   as company_id,
  c.vansale_customer_code,
  c.name,
  c.allocation_mode,
  c.warn_threshold_pct,
  c.credit_term_days,
  c.active,
  coalesce(s.credit_limit, c.credit_limit)  as credit_limit,
  coalesce(s.credit_remaining, 0)           as credit_remaining,
  coalesce(s.overdue_amount, 0)             as overdue_amount,
  coalesce(s.overdue_days, 0)               as overdue_days,
  s.captured_at,
  coalesce(p.provisional, 0)                as provisional_outstanding
from fleet_companies c
left join lateral (
  select v.credit_limit, v.credit_remaining, v.overdue_amount, v.overdue_days, v.captured_at
  from vansale_credit_snapshots v
  where v.company_id = c.id
  order by v.captured_at desc
  limit 1
) s on true
left join lateral (
  select sum(pc.amount) as provisional
  from provisional_credits pc
  where pc.company_id = c.id and pc.reversed_at is null
) p on true;

create view company_credit as
select
  b.*,
  -- A customer who has paid owes less, so provisional credit RAISES the
  -- usable limit. It is reversed once Vansale's own figure includes the
  -- payment, so the money is never counted twice.
  b.credit_remaining + b.provisional_outstanding as available,
  case
    when b.captured_at is null then 'UNKNOWN'
    when b.overdue_amount > 0 then 'RED'
    when b.credit_remaining + b.provisional_outstanding <= 0 then 'RED'
    when b.credit_limit > 0
     and b.credit_remaining + b.provisional_outstanding
         < b.credit_limit * b.warn_threshold_pct / 100.0 then 'AMBER'
    else 'GREEN'
  end as credit_status
from company_credit_base b;

-- Everything the forecourt screen needs, in one lookup by tag.
create view tag_lookup as
select
  t.tid,
  t.epc,
  v.id          as vehicle_id,
  v.plate,
  v.vehicle_type,
  v.status      as vehicle_status,
  cc.company_id,
  cc.name       as company_name,
  cc.vansale_customer_code,
  cc.credit_limit,
  cc.available,
  cc.overdue_amount,
  cc.overdue_days,
  cc.credit_status,
  cc.captured_at,
  cc.allocation_mode
from vehicle_tags t
join vehicles v        on v.id = t.vehicle_id
join company_credit cc on cc.company_id = v.company_id
where t.unbound_at is null;

commit;
