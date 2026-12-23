-- Receiving bank accounts and verified slips.  Run after 001_schema.sql.
begin;

-- The accounts KCP will accept a transfer into.
--
-- Only the MASKED form is stored, because that is all the slip service returns
-- and all we need to compare against. Keeping full account numbers would be
-- more sensitive data at rest for no gain.
create table bank_accounts (
  id              bigserial primary key,
  bank_name       text        not null,
  account_name    text        not null,
  masked_account  text        not null,      -- as the slip shows it, e.g. xxx-x-x1234-x
  last4           text,
  is_dummy        boolean     not null default false,
  active          boolean     not null default true,
  note            text,
  created_at      timestamptz not null default now()
);
create index bank_accounts_active_idx on bank_accounts (active);

-- One row per slip we have accepted or rejected.
--
-- trans_ref is unique: this, not the slip service's own duplicate flag, is what
-- actually stops one slip being used twice. A rejected slip is kept too, so a
-- customer asking "why was mine refused" can be answered.
create table payment_slips (
  id             bigserial primary key,
  trans_ref      text        not null unique,
  company_id     bigint      references fleet_companies(id) on delete set null,
  amount         numeric(14,2) not null,
  slip_datetime  timestamptz,
  sender_name    text,
  sender_bank    text,
  receiver_name  text,
  receiver_bank  text,
  receiver_masked text,
  bank_account_id bigint     references bank_accounts(id) on delete set null,
  image_sha256   text,
  image_name     text,
  verifier       text        not null,        -- easyslip | mock
  raw            jsonb,
  status         text        not null,        -- ACCEPTED | REJECTED
  reject_reason  text,
  submitted_by   text,
  created_at     timestamptz not null default now()
);
create index payment_slips_company_idx on payment_slips (company_id, created_at desc);
create index payment_slips_status_idx  on payment_slips (status, created_at desc);

commit;
