-- Fixture: one transfer of 50,000 allocated FIFO across four bills.
--
-- The shape that matters is the ordinary one: three bills cleared in full and
-- a fourth left part paid, because that is what FIFO produces nearly every
-- time, and Vansale's import refuses the part-paid one. A fixture of only
-- whole payments would never exercise the rule the whole design turns on.
begin;
delete from allocation_lines;
delete from allocation_drafts;
delete from payment_slips where trans_ref like 'VSTEST%';
delete from vansale_invoices where document_no like 'SIA12612001%' or document_no like 'SJA12612001%';

insert into vansale_invoices (document_no, doc_date, customer_code, customer_name, branch,
       amount, paid, outstanding, payment_status, credit_term_days, overdue_days, status_as_of)
values
 ('SIA1261200101','2026-12-05','ST51315','หจก. อีสานรวมใจขนส่ง','สีดา',20000.00,0,20000.00,'ค้างชำระ',30,3,current_date),
 ('SIA1261200102','2026-12-07','ST51315','หจก. อีสานรวมใจขนส่ง','สีดา',25000.00,0,25000.00,'ค้างชำระ',30,1,current_date),
 ('SIA1261200103','2026-12-09','ST51315','หจก. อีสานรวมใจขนส่ง','สีดา',18000.00,0,18000.00,'ค้างชำระ',30,0,current_date),
 ('SJA1261200104','2026-12-10','ST51315','หจก. อีสานรวมใจขนส่ง','สีดา', 4000.00,0, 4000.00,'ค้างชำระ',30,0,current_date);

with s as (
  insert into payment_slips (trans_ref, company_id, amount, bank_account_id,
                             slip_datetime, verifier, status, source)
  select 'VSTEST-1', (select id from fleet_companies where vansale_customer_code='ST51315'),
         50000.00, (select id from bank_accounts order by id limit 1), now(), 'test', 'VERIFIED', 'PORTAL'
  returning id, company_id
), d as (
  insert into allocation_drafts (slip_id, company_id, amount, allocated, remainder,
                                 mode, status, confirmed_by, confirmed_at)
  select s.id, s.company_id, 50000, 50000, 0, 'CONFIRM', 'CONFIRMED', 'acct', now() from s
  returning id
)
insert into allocation_lines (draft_id, document_no, amount, outstanding_before, partial)
select d.id, v.no, v.amt, v.ob, v.p from d,
 (values ('SIA1261200101',20000.00,20000.00,false),
         ('SIA1261200102',25000.00,25000.00,false),
         ('SIA1261200103', 5000.00,18000.00,true),
         ('SJA1261200104', 4000.00, 4000.00,false)) as v(no,amt,ob,p);
commit;
