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
