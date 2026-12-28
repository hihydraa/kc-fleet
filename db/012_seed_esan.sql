-- Dummy trading history for หจก. อีสานรวมใจขนส่ง (ST51315), so the customer
-- portal and the forecourt screen can be shown with a company that actually
-- looks used: every vehicle tagged, bills outstanding, recent fills.
--
-- The figures are built to AGREE with the credit snapshot already seeded for
-- this customer (limit 100,000, remaining -3,250, overdue 18,600 at 21 days):
--   outstanding 103,250 = 100,000 - (-3,250)
--   of which     18,600 is past the 30-day term
-- If those two ever disagree the portal shows one number and the bills add up
-- to another, which is exactly the bug this file is written to avoid.
--
-- Dates are stored relative to current_date, so the data does not quietly go
-- stale into "everything is 400 days overdue" if the demo sits for a month.
-- Safe to re-run: nothing is inserted twice.
begin;

-- ---------------------------------------------------------------- 1. tags
-- One live tag per vehicle. EPC numbering continues from whatever is already
-- bound, so a tag issued by hand through /tags can never collide with these.
with base as (
  select coalesce(max((substring(epc from '[0-9]+$'))::int), 0) as n
  from vehicle_tags where epc like 'KCP-%'
),
todo as (
  select v.id as vehicle_id,
         row_number() over (order by v.plate) as k
  from vehicles v
  join fleet_companies c on c.id = v.company_id
  where c.vansale_customer_code = 'ST51315'
    and not exists (
      select 1 from vehicle_tags t
      where t.vehicle_id = v.id and t.unbound_at is null
    )
)
insert into vehicle_tags (vehicle_id, tid, epc, created_by)
select todo.vehicle_id,
       upper('E2801160600002' || lpad(to_hex(500000 + (base.n + todo.k) * 137), 8, '0') || 'AB'),
       'KCP-' || lpad((base.n + todo.k)::text, 5, '0'),
       'seed'
from todo, base;

-- ------------------------------------------------------------ 2. invoices
-- 7 open (103,250 total) and 2 already settled, so the "บิลที่ชำระแล้ว" tab
-- is not empty either.
insert into vansale_invoices
  (document_no, doc_date, customer_code, customer_name, branch,
   amount, paid, outstanding, payment_status, credit_term_days, status_as_of)
select d.document_no,
       current_date - d.age,
       'ST51315', 'หจก. อีสานรวมใจขนส่ง', 'สีดา',
       d.amount, d.paid, d.amount - d.paid,
       case when d.amount - d.paid > 0 then 'ค้างชำระ' else 'ชำระครบแล้ว' end,
       30, now()
from (values
  -- overdue: 11,400 + 7,200 = 18,600
  ('SIA6811-0417', 51, 23400.00, 12000.00),
  ('SIA6811-0431', 49,  7200.00,     0.00),
  -- within term: 84,650
  ('SIA6812-0502', 25, 19850.00,     0.00),
  ('SIA6812-0548', 19, 16320.00,     0.00),
  ('SIA6812-0577', 14, 21480.00,     0.00),
  ('SIA6812-0611',  9, 14760.00,     0.00),
  ('SIA6812-0640',  4, 12240.00,     0.00),
  -- settled
  ('SIA6810-0388', 68, 15600.00, 15600.00),
  ('SIA6811-0402', 56, 18900.00, 18900.00)
) as d(document_no, age, amount, paid)
on conflict (document_no) do nothing;

-- Overdue days are derived, never typed in, so they stay true as time passes.
update vansale_invoices
   set overdue_days = greatest(0, (current_date - doc_date) - credit_term_days)
 where customer_code = 'ST51315' and outstanding > 0;

-- --------------------------------------------------------- 3. recent fills
-- 14 completed fills over the last 12 days, spread across the four nozzles.
-- Diesel at roughly 32.15 THB/litre, trailers taking more than meter trucks.
insert into pump_sessions
  (pump_point_id, vehicle_id, company_id, tag_code, plate, status,
   credit_status_at_read, available_at_read, captured_at_read,
   litres, amount, staff, started_at, finished_at)
select p.id, v.id, v.company_id, t.epc, v.plate, 'DONE',
       case when f.n <= 3 then 'RED' when f.n <= 6 then 'AMBER' else 'GREEN' end,
       round((28000 - f.n * 1900)::numeric, 2),
       now() - (f.n || ' days')::interval,
       f.litres,
       round(f.litres * 32.15, 2),
       case when f.n % 2 = 0 then 'สมชาย' else 'นฤมล' end,
       -- written as Bangkok wall-clock time: stored bare, a 07:14 fill would
       -- be read back as 14:14 on a UTC server and the demo would show every
       -- truck filling up in the middle of the night.
       ((current_date - f.n) + f.at) at time zone 'Asia/Bangkok',
       ((current_date - f.n) + f.at + interval '11 minutes') at time zone 'Asia/Bangkok'
from (values
  ( 1, 'A1', 1, 520.00, time '07:14'), ( 1, 'B2',  6, 310.00, time '15:48'),
  ( 2, 'A2', 2, 480.00, time '06:52'), ( 3, 'B1',  7, 545.00, time '08:30'),
  ( 3, 'A1', 3, 295.00, time '17:05'), ( 4, 'B2',  8, 505.00, time '07:41'),
  ( 5, 'A2', 4, 560.00, time '09:18'), ( 6, 'B1',  9, 330.00, time '14:22'),
  ( 7, 'A1', 5, 515.00, time '06:38'), ( 8, 'B2', 10, 490.00, time '16:10'),
  ( 9, 'A2', 1, 300.00, time '07:55'), (10, 'B1',  2, 535.00, time '08:12'),
  (11, 'A1', 6, 470.00, time '13:40'), (12, 'B2',  3, 525.00, time '07:03')
) as f(n, pump, slot, litres, at)
join pump_points p on p.code = f.pump
join (
  select v.*, row_number() over (order by v.plate) as k
  from vehicles v
  join fleet_companies c on c.id = v.company_id
  where c.vansale_customer_code = 'ST51315'
) v on v.k = f.slot
join vehicle_tags t on t.vehicle_id = v.id and t.unbound_at is null
where not exists (
  select 1 from pump_sessions s
  where s.vehicle_id = v.id
    and s.started_at = ((current_date - f.n) + f.at) at time zone 'Asia/Bangkok' 
);

-- ------------------------------------- 4. five months of earlier history
-- Enough past for the performance dashboard to have a trend to draw. Values
-- are derived from the row number rather than random(), so re-running this
-- file produces the same rows and the guard below really does catch them.
insert into pump_sessions
  (pump_point_id, vehicle_id, company_id, tag_code, plate, status,
   credit_status_at_read, available_at_read, captured_at_read,
   litres, amount, staff, started_at, finished_at)
select p.id, v.id, v.company_id, t.epc, v.plate, 'DONE', 'GREEN', 42000.00,
       g.ts, g.litres, round(g.litres * g.price, 2),
       case when g.n % 3 = 0 then 'สมชาย' when g.n % 3 = 1 then 'นฤมล' else 'ประสิทธิ์' end,
       g.ts, g.ts + interval '9 minutes'
from (
  select n,
         1 + (n * 7) % 20                                   as slot,
         (n % 4)                                            as pump,
         (280 + (n * 53) % 300)::numeric(10,2)              as litres,
         (31.50 + (n % 7) * 0.25)::numeric(10,4)            as price,
         (((current_date - (14 + (n * 17) % 150))
            + (time '06:00' + ((n * 37) % 780) * interval '1 minute'))
          at time zone 'Asia/Bangkok')                      as ts
  from generate_series(1, 95) as n
) g
join (select id, code, row_number() over (order by code) - 1 as k from pump_points) p on p.k = g.pump
join (
  select v.*, row_number() over (order by v.plate) as k
  from vehicles v join fleet_companies c on c.id = v.company_id
  where c.vansale_customer_code = 'ST51315'
) v on v.k = g.slot
join vehicle_tags t on t.vehicle_id = v.id and t.unbound_at is null
where not exists (
  select 1 from pump_sessions s where s.vehicle_id = v.id and s.started_at = g.ts
);

-- ------------------------------------------ 5. a few fills worth a look
-- The dashboard flags unusual fills. With only tidy data there is nothing to
-- flag and the feature cannot be seen working, so these three are deliberate:
-- one at night, one pair close together, one well above that lorry's usual.
insert into pump_sessions
  (pump_point_id, vehicle_id, company_id, tag_code, plate, status,
   credit_status_at_read, available_at_read, captured_at_read,
   litres, amount, staff, started_at, finished_at)
select p.id, v.id, v.company_id, t.epc, v.plate, 'DONE', 'GREEN', 39000.00,
       o.ts, o.litres, round(o.litres * 32.15, 2), 'สมชาย', o.ts, o.ts + interval '10 minutes'
from (values
  (3,  13, 540.00, time '02:41'),   -- middle of the night
  (7,   5, 430.00, time '09:20'),   -- and again 38 minutes later
  (7,   5, 395.00, time '09:58'),
  (11,  9, 980.00, time '10:15')    -- far more than that lorry normally takes
) as raw(dayback, slot, litres, at)
cross join lateral (
  select raw.slot, raw.litres,
         ((current_date - raw.dayback) + raw.at) at time zone 'Asia/Bangkok' as ts
) o
join (select id, row_number() over (order by code) - 1 as k from pump_points) p
  on p.k = (o.slot % 4)
join (
  select v.*, row_number() over (order by v.plate) as k
  from vehicles v join fleet_companies c on c.id = v.company_id
  where c.vansale_customer_code = 'ST51315'
) v on v.k = o.slot
join vehicle_tags t on t.vehicle_id = v.id and t.unbound_at is null
where not exists (
  select 1 from pump_sessions s where s.vehicle_id = v.id and s.started_at = o.ts
);

commit;
