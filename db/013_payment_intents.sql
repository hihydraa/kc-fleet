-- ใบแจ้งชำระ: the customer's commitment to pay a named amount, made BEFORE
-- any money moves.
--
-- Why this exists. Previously a slip arrived and the system worked out what it
-- was probably for. Now the customer picks bills, the system fixes the amount,
-- and the QR carries that amount. When the slip turns up we already know what
-- we expected, so "did they pay the right amount" is a comparison instead of a
-- guess. That one change removes most of the ways a payment can be misread.
begin;

do $$ begin
  create type intent_status as enum ('AWAITING','PAID','EXPIRED','CANCELLED');
exception when duplicate_object then null; end $$;

create sequence if not exists payment_intent_ref_seq;

create table if not exists payment_intents (
  id           bigserial primary key,
  reference    text          not null unique,
  company_id   bigint        not null references fleet_companies(id) on delete cascade,
  amount       numeric(14,2) not null check (amount > 0),
  doc_numbers  text[]        not null,
  skip_reason  text,
  status       intent_status not null default 'AWAITING',
  payee_label  text          not null,      -- what the customer is told they are paying
  payee_is_real boolean      not null default false,
  qr_payload   text          not null,
  slip_id      bigint        references payment_slips(id) on delete set null,
  paid_amount  numeric(14,2),
  created_by   text,
  created_at   timestamptz   not null default now(),
  expires_at   timestamptz   not null,
  settled_at   timestamptz
);

-- One live request per company. Two open QR codes for overlapping bills is how
-- a single transfer ends up being claimed against both of them.
create unique index if not exists payment_intents_one_live
  on payment_intents (company_id) where status = 'AWAITING';
create index if not exists payment_intents_company_idx
  on payment_intents (company_id, created_at desc);

-- Expiry is read, not scheduled: no job has to run for a stale request to stop
-- counting, so a paused worker can never leave an hour-old QR looking live.
create or replace view payment_intent_view as
select i.*,
       (i.status = 'AWAITING' and i.expires_at > now())  as is_live,
       (i.status = 'AWAITING' and i.expires_at <= now()) as is_stale,
       greatest(0, extract(epoch from (i.expires_at - now()))::int) as seconds_left,
       c.name as company_name
from payment_intents i
join fleet_companies c on c.id = i.company_id;

commit;
