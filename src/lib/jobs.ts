import 'server-only';
import { q, q1 } from './db';

export const LEASE_MINUTES = 10;

/**
 * Queue a receipt for the worker.
 *
 * Refuses silently if the draft is not CONFIRMED or has already been keyed:
 * the queue must never be able to ask for a payment that is already in
 * Vansale. The partial unique index stops the second live job; this stops the
 * first one being created for work that is already finished.
 */
export async function enqueueReceipt(draftId: string) {
  await q(
    `insert into vansale_jobs (kind, draft_id)
     select 'KEY_RECEIPT', d.id from allocation_drafts d
      where d.id = $1 and d.status = 'CONFIRMED' and d.vansale_receipt_no is null
     on conflict do nothing`,
    [draftId]
  );
}

export type ClaimedJob = {
  id: string; kind: string; draft_id: string | null; attempts: number;
  payload: unknown;
};

/**
 * Hands out work.
 *
 * `for update skip locked` means two workers can poll at once and never get
 * the same row — the alternative, checking then updating, hands the same
 * receipt to both of them under load.
 */
export async function claimJobs(worker: string, kinds: string[], max: number) {
  return q<ClaimedJob>(
    `with ready as (
       select id from vansale_jobs
        where status = 'QUEUED' and kind = any($2::job_kind[])
        order by created_at
        limit $3
        for update skip locked
     )
     update vansale_jobs j
        set status = 'CLAIMED', claimed_by = $1, claimed_at = now(),
            lease_until = now() + ($4 || ' minutes')::interval,
            attempts = j.attempts + 1
       from ready
      where j.id = ready.id
      returning j.id::text, j.kind::text, j.draft_id::text, j.attempts,
                (select to_jsonb(x) from (
                   select d.id::text as draft_id, d.amount, c.vansale_customer_code,
                          c.name as company_name, s.trans_ref, s.slip_datetime,
                          (select json_agg(json_build_object(
                             'document_no', l.document_no, 'amount', l.amount)
                             order by l.document_no)
                             from allocation_lines l where l.draft_id = d.id) as lines
                     from allocation_drafts d
                     join fleet_companies c on c.id = d.company_id
                     left join payment_slips s on s.id = d.slip_id
                    where d.id = j.draft_id
                 ) x) as payload`,
    [worker, kinds, max, String(LEASE_MINUTES)]
  );
}

/**
 * A job whose lease ran out.
 *
 * A pull can simply go back in the queue — reading twice costs nothing. A
 * KEY_RECEIPT cannot: the worker may have pressed save before it died, and
 * from here there is no way to tell. Retrying would be how one payment becomes
 * two receipts, so it goes to a human instead.
 */
export async function sweepExpired() {
  await q(
    `update vansale_jobs
        set status = case when kind = 'KEY_RECEIPT' then 'NEEDS_CHECK'::job_status
                              else 'QUEUED'::job_status end,
            error = case when kind = 'KEY_RECEIPT'
                    then 'งานค้างเกินเวลา ต้องเข้าไปดูใน Vansale ว่าใบรับชำระถูกบันทึกไปแล้วหรือยัง'
                    else error end,
            claimed_by = null, lease_until = null
      where status = 'CLAIMED' and lease_until < now()`
  );
}

export async function finishJob(
  id: string,
  outcome: { ok: boolean; status?: 'DONE' | 'FAILED' | 'NEEDS_CHECK'; result?: unknown; error?: string }
) {
  const status = outcome.status ?? (outcome.ok ? 'DONE' : 'FAILED');
  return q1<{ id: string; kind: string; draft_id: string | null }>(
    `update vansale_jobs
        set status = $2::job_status, result = $3::jsonb, error = nullif($4,''),
            finished_at = now(), lease_until = null
      where id = $1 and status = 'CLAIMED'
      returning id::text, kind::text, draft_id::text`,
    [id, status, JSON.stringify(outcome.result ?? null), outcome.error ?? '']
  );
}

export async function queueCounts() {
  return q<{ kind: string; status: string; n: number }>(
    `select kind::text, status::text, count(*)::int as n
       from vansale_jobs group by 1,2 order by 1,2`
  );
}
