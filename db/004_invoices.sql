-- Credit invoices copied out of POS Vansale.  Run after 001_schema.sql.
begin;

-- A copy of what the Vansale credit-invoice report said, per document.
--
-- Vansale remains the source of truth.  Two things make that explicit here:
-- captured_at on every row, and status_as_of, because the report's
-- "สถานะการชำระ" column is the status on the day the report was RUN, not the
-- status on the invoice date.  Reading it as live is the mistake this table
-- is shaped to prevent.
create table vansale_invoices (
  id               bigserial primary key,
  document_no      text        not null unique,
  doc_date         date,
  customer_code    text        not null,
  customer_name    text,
  branch           text,
  amount           numeric(14,2) not null default 0,
  paid             numeric(14,2) not null default 0,
  outstanding      numeric(14,2) not null default 0,
  payment_status   text,
  credit_term_days int         not null default 0,
  overdue_days     int         not null default 0,
  doc_note         text,
  status_as_of     timestamptz not null,
  first_seen_at    timestamptz not null default now(),
  captured_at      timestamptz not null default now()
);
create index vansale_invoices_cust_idx on vansale_invoices (customer_code, doc_date);
create index vansale_invoices_open_idx on vansale_invoices (customer_code)
  where outstanding > 0;

-- Each import, so a wrong figure can be traced to the file it came from.
create table invoice_imports (
  id          bigserial primary key,
  source      text        not null,
  rows_seen   int         not null default 0,
  rows_saved  int         not null default 0,
  unknown_codes text[],
  actor       text,
  at          timestamptz not null default now()
);

-- Invoices joined to the fleet companies we know about.  Invoices whose
-- customer code is not a fleet customer are kept but marked, rather than
-- dropped: a missing code is usually a typo in our own company record.
create view invoice_view as
select
  i.*,
  c.id   as company_id,
  c.name as fleet_company_name,
  (c.id is not null) as is_fleet_customer,
  case
    when i.outstanding <= 0 then 'PAID'
    when i.overdue_days > 0 then 'OVERDUE'
    else 'OPEN'
  end as state,
  case
    when i.doc_date is null or i.credit_term_days = 0 then null
    else i.doc_date + (i.credit_term_days || ' days')::interval
  end as due_date
from vansale_invoices i
left join fleet_companies c on c.vansale_customer_code = i.customer_code;

-- What each fleet company currently owes, from the invoice copy.
create view company_outstanding as
select
  c.id   as company_id,
  c.vansale_customer_code,
  c.name,
  count(i.id) filter (where i.outstanding > 0)                       as open_invoices,
  coalesce(sum(i.outstanding) filter (where i.outstanding > 0), 0)   as outstanding_total,
  count(i.id) filter (where i.outstanding > 0 and i.overdue_days > 0) as overdue_invoices,
  coalesce(sum(i.outstanding) filter (where i.outstanding > 0 and i.overdue_days > 0), 0)
                                                                      as overdue_total,
  max(i.overdue_days) filter (where i.outstanding > 0)               as worst_overdue_days,
  max(i.captured_at)                                                 as captured_at
from fleet_companies c
left join vansale_invoices i on i.customer_code = c.vansale_customer_code
group by c.id, c.vansale_customer_code, c.name;

commit;
