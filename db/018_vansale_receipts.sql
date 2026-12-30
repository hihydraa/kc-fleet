-- Keying receipts back into Vansale, through its own CSV import.
--
-- Vansale's import page states ten rules. Three of them shape this:
--
--   7. the amount must equal the bill's outstanding EXACTLY, so a bill that
--      was only part paid cannot go through the import at all
--   3. the receipt is dated the day it is keyed; back-dating is not possible
--   4. the receiving account is always recorded as "นำเข้ารับชำระหนี้",
--      so which bank the money actually arrived in is not carried across
--
-- Rule 7 is the one that decides the design. FIFO allocation almost always
-- leaves the last bill part paid, so each payment splits into bills the import
-- can take and one that a person must key. Marking that split per line, rather
-- than per payment, is what lets the safe part go automatically while the rest
-- waits for someone.
begin;

alter table allocation_lines
  add column if not exists vansale_keyed_at timestamptz,
  add column if not exists vansale_keyed_by text,
  add column if not exists vansale_batch    text;

create index if not exists allocation_lines_unkeyed
  on allocation_lines (vansale_keyed_at) where vansale_keyed_at is null;

create sequence if not exists vansale_batch_seq;

/**
 * Everything confirmed but not yet keyed into Vansale, with the reason it
 * cannot be imported where there is one.
 *
 * `blocked` is checked against the invoice as last pulled, not against what
 * our copy said when the money was allocated. Vansale rejects the whole file
 * when one amount disagrees, so a bill whose outstanding has moved since -
 * someone keyed it by hand, a credit note landed - has to leave the file
 * rather than take the rest of the file down with it.
 */
create or replace view vansale_receipt_todo as
select
  l.id,
  l.draft_id,
  l.document_no,
  l.amount,
  l.partial,
  d.company_id,
  c.name              as company_name,
  c.vansale_customer_code,
  d.confirmed_at,
  s.trans_ref,
  i.outstanding       as outstanding_now,
  i.payment_status,
  -- SI and SJ are told apart by the document number itself, which is how
  -- Vansale numbers them. Nothing else in the row carries the document type.
  case when l.document_no like 'SJ%' then 'SJ' else 'SI' end as doc_type,
  case
    when l.partial                      then 'ชำระบางส่วน — Vansale รับเฉพาะยอดเต็ม'
    when i.document_no is null          then 'ไม่พบบิลนี้ในข้อมูลที่ดึงมาจาก Vansale'
    when i.payment_status = 'ชำระแล้ว'  then 'Vansale บันทึกว่าชำระแล้ว'
    when i.outstanding <> l.amount      then 'ยอดไม่ตรงกับยอดค้างใน Vansale (' || i.outstanding || ')'
    else null
  end as blocked
from allocation_lines l
join allocation_drafts d on d.id = l.draft_id
left join fleet_companies c on c.id = d.company_id
left join payment_slips s on s.id = d.slip_id
left join vansale_invoices i on i.document_no = l.document_no
where d.status = 'CONFIRMED'
  and l.vansale_keyed_at is null;

insert into schema_migrations (file, applied_by) values ('018_vansale_receipts.sql', 'migration')
on conflict (file) do nothing;

commit;
