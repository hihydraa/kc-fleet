-- Fixture for the cleanup test.
--
-- The situation that matters is a branch holding a mix: bills nothing has
-- touched, and one bill that a payment has already been matched against. The
-- second kind must survive a delete, because an allocation pointing at a bill
-- that no longer exists is a hole in the record of somebody's money.
begin;

-- ล้างสาขา A1 และ A3 ให้หมด ไม่ใช่แค่แถวที่ชื่อขึ้นต้นด้วย UITEST
-- รันครั้งแรกผ่าน แต่รอบสองเจอบิลที่ค้างจากการทดสอบก่อนหน้าปนอยู่ แล้วนับผิด
-- เทสต์ที่ผ่านเพราะฐานข้อมูลบังเอิญสะอาด ไม่ใช่เทสต์
delete from allocation_lines l
 where exists (select 1 from vansale_invoices i
               where i.document_no = l.document_no
                 and (i.branch like 'A1%' or i.branch like 'A3%'));
delete from vansale_invoices where branch like 'A1%' or branch like 'A3%';
delete from payment_slips where trans_ref = 'UITEST-SLIP';

insert into vansale_invoices (document_no, doc_date, customer_code, customer_name, branch,
       amount, paid, outstanding, payment_status, credit_term_days, overdue_days, status_as_of)
values
 ('UITEST-A1-1','2026-12-01','ST51132','ปั้มฉลองบริการ','A1 : V1 สาย มิเตอร์ 65',
   20314.10, 0, 20314.10,'ค้างชำระ',30,2,current_date),
 ('UITEST-A1-2','2026-12-04','ST51047','โกโก้ บริการ','A1 : V1 สาย มิเตอร์ 65',
   3892.00, 3892.00, 0,'ชำระแล้ว',30,0,current_date),
 ('UITEST-A1-3','2026-12-08','ST51016','พ่อณัฐพงษ์','A1 : V1 สาย มิเตอร์ 65',
   1500.00, 0, 1500.00,'ค้างชำระ',30,0,current_date),
 ('UITEST-A3-1','2026-12-02','ST99999','ลูกค้าสาย A3','A3 : V3 สาย 66',
   9000.00, 0, 9000.00,'ค้างชำระ',30,0,current_date);

-- ใบแรกถูกตัดชำระไปแล้ว จึงต้องลบไม่ได้
with s as (
  insert into payment_slips (trans_ref, company_id, amount, bank_account_id,
                             slip_datetime, verifier, status, source)
  select 'UITEST-SLIP', (select id from fleet_companies order by id limit 1), 20314.10,
         (select id from bank_accounts order by id limit 1), now(), 'test', 'VERIFIED', 'PORTAL'
  returning id, company_id
), d as (
  insert into allocation_drafts (slip_id, company_id, amount, allocated, remainder, mode, status)
  select s.id, s.company_id, 20314.10, 20314.10, 0, 'CONFIRM', 'CONFIRMED' from s
  returning id
)
insert into allocation_lines (draft_id, document_no, amount, outstanding_before, partial)
select d.id, 'UITEST-A1-1', 20314.10, 20314.10, false from d;

commit;
