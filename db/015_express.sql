-- Express is the accounting system of record, and we do not touch it.
--
-- So the last step of a payment is a person: branch accounting keys the
-- receipt into Express by hand. This migration gives that step somewhere to
-- live, so it can be tracked instead of remembered.
begin;

alter table allocation_drafts add column if not exists express_ref      text;
alter table allocation_drafts add column if not exists express_keyed_by text;
alter table allocation_drafts add column if not exists express_keyed_at timestamptz;
alter table allocation_drafts add column if not exists express_note     text;

-- PORTAL: the customer paid through the portal and EasySlip read the slip.
-- MANUAL: the money arrived the old way - the customer rang accounting and
-- transferred - and accounting recorded it afterwards. Without this, those
-- payments are invisible to us and the portal keeps showing the customer
-- bills they have already paid, which is how somebody pays twice.
alter table payment_slips add column if not exists source text not null default 'PORTAL';

create index if not exists allocation_drafts_express_idx
  on allocation_drafts (express_keyed_at) where express_keyed_at is null;

/*
 * What branch accounting works from.
 *
 * Deliberately NOT limited to drafts the bot has already keyed into Vansale:
 * while the bot is in SHADOW it keys nothing, and an empty worklist would
 * leave real payments unrecorded in Express. The Vansale state is shown as a
 * column instead, so accounting can see both halves and judge.
 */
create or replace view express_worklist as
select d.id::text                                   as draft_id,
       d.created_at,
       c.name                                       as company_name,
       c.vansale_customer_code,
       d.amount                                     as paid_amount,
       d.allocated,
       d.remainder,
       d.status::text                               as draft_status,
       d.vansale_receipt_no,
       d.keyed_at                                   as vansale_keyed_at,
       d.express_ref, d.express_keyed_by, d.express_keyed_at, d.express_note,
       s.trans_ref, s.slip_datetime, s.sender_name, s.sender_bank,
       s.receiver_masked, s.source                  as payment_source,
       s.submitted_by,
       b.bank_name || ' ' || b.masked_account       as receiving_account,
       (select count(*) from allocation_lines l where l.draft_id = d.id)::int as line_count,
       (select coalesce(sum(l.amount), 0) from allocation_lines l where l.draft_id = d.id) as line_total,
       -- The check accounting should not have to do in their head.
       (select coalesce(sum(l.amount), 0) from allocation_lines l where l.draft_id = d.id)
         + d.remainder = d.amount                   as totals_agree
from allocation_drafts d
join fleet_companies c on c.id = d.company_id
left join payment_slips s on s.id = d.slip_id
left join bank_accounts b on b.id = s.bank_account_id
where d.status in ('CONFIRMED', 'KEYED');

commit;
