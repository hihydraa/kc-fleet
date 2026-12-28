import 'server-only';
import { q, q1 } from './db';

/**
 * Every function here takes companyId as its FIRST argument and filters by it.
 * None of them accepts a company from the request. That is the whole isolation
 * story for the portal: there is no code path that could serve another
 * customer's rows.
 */

export type Overview = {
  credit_limit: string; credit_remaining: string; provisional_outstanding: string;
  available: string; overdue_amount: string; overdue_days: number;
  credit_status: string; captured_at: string | null;
};

export const overview = (companyId: string) =>
  q1<Overview>(`select * from company_credit where company_id = $1`, [companyId]);

export type PortalInvoice = {
  id: string; document_no: string; doc_date: string | null;
  amount: string; paid: string; outstanding: string;
  overdue_days: number; due_date: string | null; state: string;
  pending_status: string | null;
};

/**
 * Open invoices, with the state of any payment already working its way
 * through. Without that last column a customer would pay the same bill twice
 * because the first payment is not visible in Vansale yet.
 */
export const openInvoices = (companyId: string) =>
  q<PortalInvoice>(
    `select i.id, i.document_no, i.doc_date::text, i.amount, i.paid, i.outstanding,
            i.overdue_days, i.due_date::text, i.state,
            (select d.status::text
             from allocation_lines l
             join allocation_drafts d on d.id = l.draft_id
             where l.document_no = i.document_no
               and d.status in ('DRAFT','CONFIRMED')
             order by d.created_at desc limit 1) as pending_status
     from invoice_view i
     where i.company_id = $1 and i.outstanding > 0
     order by i.doc_date nulls last, i.document_no`,
    [companyId]
  );

export const paidInvoices = (companyId: string) =>
  q<PortalInvoice>(
    `select i.id, i.document_no, i.doc_date::text, i.amount, i.paid, i.outstanding,
            i.overdue_days, i.due_date::text, i.state, null as pending_status
     from invoice_view i
     where i.company_id = $1 and i.outstanding <= 0
     order by i.doc_date desc nulls last limit 50`,
    [companyId]
  );

export type PortalVehicle = {
  id: string; plate: string; vehicle_type: string | null; status: string;
  epc: string | null; fills_30d: string; litres_30d: string | null; last_fill: string | null;
};

export const vehicles = (companyId: string) =>
  q<PortalVehicle>(
    `select v.id, v.plate, v.vehicle_type, v.status, t.epc,
            (select count(*) from pump_sessions s
             where s.vehicle_id = v.id and s.status = 'DONE'
               and s.started_at > now() - interval '30 days')            as fills_30d,
            (select sum(s.litres) from pump_sessions s
             where s.vehicle_id = v.id and s.status = 'DONE'
               and s.started_at > now() - interval '30 days')            as litres_30d,
            (select max(s.started_at)::text from pump_sessions s
             where s.vehicle_id = v.id and s.status = 'DONE')            as last_fill
     from vehicles v
     left join vehicle_tags t on t.vehicle_id = v.id and t.unbound_at is null
     where v.company_id = $1
     order by v.status, v.plate`,
    [companyId]
  );

export const recentFills = (companyId: string, limit = 20) =>
  q<{
    id: string; plate: string | null; pump_code: string; litres: string | null;
    amount: string | null; started_at: string; credit_status_at_read: string | null;
  }>(
    `select id, plate, pump_code, litres, amount, started_at::text, credit_status_at_read
     from pump_session_view
     where company_id = $1 and status = 'DONE'
     order by started_at desc limit $2`,
    [companyId, limit]
  );

export const payments = (companyId: string) =>
  q<{
    id: string; trans_ref: string; amount: string; created_at: string;
    status: string; reject_reason: string | null;
    draft_status: string | null; vansale_receipt_no: string | null;
  }>(
    `select s.id, s.trans_ref, s.amount, s.created_at::text, s.status, s.reject_reason,
            d.status::text as draft_status, d.vansale_receipt_no
     from payment_slips s
     left join allocation_drafts d on d.slip_id = s.id
     where s.company_id = $1
     order by s.created_at desc limit 50`,
    [companyId]
  );

/** Invoices the customer ticked, re-read server-side. Never trust the posted amounts. */
export const invoicesByDocs = (companyId: string, docs: string[]) =>
  q<{ document_no: string; outstanding: string; overdue_days: number; doc_date: string | null }>(
    `select document_no, outstanding, overdue_days, doc_date::text
     from invoice_view
     where company_id = $1 and document_no = any($2::text[]) and outstanding > 0`,
    [companyId, docs]
  );

/* ------------------------------------------------------------------ *
 * Performance: what the fleet owner cannot get from an invoice.
 *
 * Every function here takes companyId first and filters on it, same as the
 * rest of this file. None of them accepts a company from a request.
 *
 * All time grouping is done in Asia/Bangkok. Grouped in UTC, a 06:30 fill
 * falls into the previous day and the month totals quietly disagree with the
 * customer's own records.
 * ------------------------------------------------------------------ */

export type MonthFuel = { ym: string; label: string; litres: number; amount: number; fills: number };

/** Monthly fuel spend, oldest first, with empty months kept so the gap shows. */
export async function monthlyFuel(companyId: string, months = 6): Promise<MonthFuel[]> {
  const rows = await q<MonthFuel>(
    `with span as (
       select generate_series(
         date_trunc('month', (now() at time zone 'Asia/Bangkok')) - ($2::int - 1) * interval '1 month',
         date_trunc('month', (now() at time zone 'Asia/Bangkok')),
         interval '1 month') as m
     ),
     fills as (
       select date_trunc('month', started_at at time zone 'Asia/Bangkok') as m,
              sum(litres) as litres, sum(amount) as amount, count(*) as fills
       from pump_sessions
       where company_id = $1 and status = 'DONE'
       group by 1
     )
     select to_char(span.m, 'YYYY-MM')                      as ym,
            to_char(span.m, 'Mon')                          as label,
            coalesce(fills.litres, 0)::float8               as litres,
            coalesce(fills.amount, 0)::float8               as amount,
            coalesce(fills.fills, 0)::int                   as fills
     from span left join fills on fills.m = span.m
     order by span.m`,
    [companyId, months]
  );
  return rows;
}

export type MonthCompare = {
  amount: number; litres: number; fills: number;
  prevAmount: number; prevLitres: number; prevFills: number;
};

/** This calendar month against the last, for the change figures on the tiles. */
export async function monthCompare(companyId: string): Promise<MonthCompare> {
  const r = await q1<MonthCompare>(
    `with b as (select date_trunc('month', (now() at time zone 'Asia/Bangkok')) as m),
     f as (
       select date_trunc('month', started_at at time zone 'Asia/Bangkok') as m,
              sum(amount) as amount, sum(litres) as litres, count(*) as fills
       from pump_sessions where company_id = $1 and status = 'DONE' group by 1
     )
     select coalesce((select amount from f, b where f.m = b.m), 0)::float8 as "amount",
            coalesce((select litres from f, b where f.m = b.m), 0)::float8 as "litres",
            coalesce((select fills  from f, b where f.m = b.m), 0)::int    as "fills",
            coalesce((select amount from f, b where f.m = b.m - interval '1 month'), 0)::float8 as "prevAmount",
            coalesce((select litres from f, b where f.m = b.m - interval '1 month'), 0)::float8 as "prevLitres",
            coalesce((select fills  from f, b where f.m = b.m - interval '1 month'), 0)::int    as "prevFills"`,
    [companyId]
  );
  return r ?? { amount: 0, litres: 0, fills: 0, prevAmount: 0, prevLitres: 0, prevFills: 0 };
}

export type VehicleUse = { plate: string; litres: number; amount: number; fills: number };

export async function topVehicles(companyId: string, days = 30, limit = 6): Promise<VehicleUse[]> {
  return q<VehicleUse>(
    `select coalesce(plate, 'ไม่ทราบทะเบียน') as plate,
            sum(litres)::float8 as litres, sum(amount)::float8 as amount, count(*)::int as fills
       from pump_sessions
      where company_id = $1 and status = 'DONE'
        and started_at > now() - ($2 || ' days')::interval
      group by 1 order by sum(amount) desc nulls last limit $3`,
    [companyId, days, limit]
  );
}

/** Vehicles that have not filled at all in the window — an idle truck, or a tag that stopped reading. */
export async function idleVehicles(companyId: string, days = 30) {
  return q<{ plate: string; last_fill: string | null; has_tag: boolean }>(
    `select v.plate,
            (select max(s.started_at) from pump_sessions s
              where s.vehicle_id = v.id and s.status = 'DONE') as last_fill,
            exists (select 1 from vehicle_tags t
                     where t.vehicle_id = v.id and t.unbound_at is null) as has_tag
       from vehicles v
      where v.company_id = $1 and v.status = 'ACTIVE'
        and not exists (
          select 1 from pump_sessions s
           where s.vehicle_id = v.id and s.status = 'DONE'
             and s.started_at > now() - ($2 || ' days')::interval)
      order by v.plate`,
    [companyId, days]
  );
}

export type OddFill = {
  id: string; plate: string; local_at: string; litres: number | null;
  amount: number | null; kind: 'NIGHT' | 'CLOSE' | 'BIG'; note: string;
};

/**
 * Fills worth a second look.
 *
 * Deliberately called "worth checking", not "fraud". Each of these has an
 * innocent explanation most of the time — a night run, a top-up before a long
 * haul — and telling an owner their driver stole fuel on this evidence would
 * be wrong. The job is to put the handful of unusual rows in front of someone
 * who knows the context, not to reach a verdict.
 */
export async function oddFills(companyId: string, days = 30, limit = 8): Promise<OddFill[]> {
  return q<OddFill>(
    `with hist as (
       -- The baseline is drawn from three times the window. Judging a lorry
       -- against only the rows being judged gives too few fills to have a
       -- normal, and the rule then either never fires or fires on everything.
       select vehicle_id, litres from pump_sessions
        where company_id = $1 and status = 'DONE' and litres is not null
          and started_at > now() - ($2 * 3 || ' days')::interval
     ),
     f as (
       select s.id, coalesce(s.plate,'ไม่ทราบทะเบียน') as plate, s.vehicle_id,
              s.litres, s.amount, s.started_at,
              (s.started_at at time zone 'Asia/Bangkok') as local_at
         from pump_sessions s
        where s.company_id = $1 and s.status = 'DONE'
          and s.started_at > now() - ($2 || ' days')::interval
     ),
     -- A vehicle's own middle value, so a trailer is not flagged for drinking
     -- more than a pickup. Needs at least 3 fills before it means anything.
     norm as (
       select vehicle_id,
              percentile_cont(0.5) within group (order by litres) as med,
              count(*) as n
         from hist group by vehicle_id
     ),
     flagged as (
       select f.id, f.plate, f.local_at, f.litres, f.amount, 'NIGHT' as kind,
              'เติมนอกเวลาทำการ เวลา ' || to_char(f.local_at,'HH24:MI') as note
         from f
        where extract(hour from f.local_at) < 5 or extract(hour from f.local_at) >= 20

       union all
       select f.id, f.plate, f.local_at, f.litres, f.amount, 'CLOSE',
              'คันเดิมเติมซ้ำภายใน ' ||
              round(extract(epoch from (f.started_at - p.started_at)) / 60)::text || ' นาที'
         from f join f p on p.vehicle_id = f.vehicle_id and p.id <> f.id
                        and p.started_at < f.started_at
                        and p.started_at > f.started_at - interval '90 minutes'

       union all
       select f.id, f.plate, f.local_at, f.litres, f.amount, 'BIG',
              'ปริมาณสูงกว่าที่คันนี้เติมปกติ (ปกติราว ' || round(n.med)::text || ' ลิตร)'
         from f join norm n on n.vehicle_id = f.vehicle_id
        where n.n >= 3 and n.med > 0 and f.litres >= n.med * 1.8
     )
     select distinct on (id) id::text, plate, local_at::text, litres::float8,
            amount::float8, kind, note
       from flagged
      order by id, kind
      limit $3`,
    [companyId, days, limit]
  );
}
