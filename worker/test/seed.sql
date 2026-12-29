-- Fixture for the loop test.
--
-- The test used to rely on whatever the database happened to contain from
-- earlier work, so it passed on a machine that had been used and failed on a
-- fresh one. A test that only passes on a dirty database is not a test.
-- This builds the one situation the loop cares about: money has arrived and
-- been verified, the bill has been allocated, provisional credit has been
-- issued, and a receipt is waiting to be keyed into Vansale.
begin;

delete from vansale_jobs;
delete from provisional_credits;
delete from allocation_lines;
delete from allocation_drafts;
delete from payment_slips where trans_ref like 'LOOPTEST-%';

with c as (select id from fleet_companies where vansale_customer_code = 'ST51315'),
     s as (
       insert into payment_slips (trans_ref, company_id, amount, bank_account_id,
                                  slip_datetime, verifier, status, source)
       select 'LOOPTEST-0001', c.id, 5000,
              (select id from bank_accounts order by id limit 1),
              now(), 'test', 'VERIFIED', 'PORTAL'
       from c
       returning id, company_id
     ),
     d as (
       insert into allocation_drafts (slip_id, company_id, amount, allocated, remainder, mode, status, confirmed_by, confirmed_at)
       select s.id, s.company_id, 5000, 5000, 0, 'CONFIRM', 'CONFIRMED', 'acct', now() from s
       returning id, company_id, slip_id
     ),
     l as (
       insert into allocation_lines (draft_id, document_no, amount, outstanding_before, partial)
       select d.id, v.document_no, 5000, v.outstanding, true
       from d, vansale_invoices v
       where v.outstanding > 0
       order by v.doc_date limit 1
       returning draft_id
     ),
     p as (
       insert into provisional_credits (company_id, amount, slip_reference, issued_at, slip_id, draft_id)
       select d.company_id, 5000, 'LOOPTEST-0001', now(), d.slip_id, d.id from d
       returning id
     )
insert into vansale_jobs (kind, draft_id, status)
select 'KEY_RECEIPT', d.id, 'QUEUED' from d;

commit;
