-- Dummy master data: 5 companies, 100 vehicles, policy 100,000 / 30 days.
-- Replace with the real policy once it is agreed.  Safe to re-run.
begin;

insert into fleet_companies (vansale_customer_code, name, credit_limit, credit_term_days, allocation_mode)
values
  ('ST51132', 'หจก. สีดาขนส่ง',            100000, 30, 'CONFIRM'),
  ('ST51201', 'บจก. มุกดาโลจิสติกส์',       100000, 30, 'CONFIRM'),
  ('ST51244', 'หจก. กระนวนขนส่ง',          100000, 30, 'AUTO'),
  ('ST51290', 'บจก. ยางตลาดทรานสปอร์ต',   100000, 30, 'CONFIRM'),
  ('ST51315', 'หจก. อีสานรวมใจขนส่ง',      100000, 30, 'MANUAL')
on conflict (vansale_customer_code) do nothing;

-- 20 vehicles per company
insert into vehicles (company_id, plate, vehicle_type)
select c.id,
       to_char(70 + c.n, 'FM00') || '-' || to_char(1000 + c.n * 100 + g, 'FM0000') || ' กส',
       case when g % 4 = 0 then 'รถมิเตอร์' else 'รถเทรลเลอร์' end
from (select id, row_number() over (order by id) as n from fleet_companies) c,
     generate_series(1, 20) g
on conflict (company_id, plate) do nothing;

-- One snapshot so the screens have something to show before the first sync
insert into vansale_credit_snapshots (company_id, credit_limit, credit_remaining, overdue_amount, overdue_days, source)
select id, credit_limit,
       case when vansale_customer_code = 'ST51315' then -3250
            when vansale_customer_code = 'ST51201' then 8900
            else 73400 end,
       case when vansale_customer_code = 'ST51315' then 18600 else 0 end,
       case when vansale_customer_code = 'ST51315' then 21 else 0 end,
       'seed'
from fleet_companies
where not exists (select 1 from vansale_credit_snapshots v where v.company_id = fleet_companies.id);

commit;
