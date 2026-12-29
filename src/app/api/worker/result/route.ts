import { NextResponse } from 'next/server';
import { q, q1 } from '@/lib/db';
import { finishJob } from '@/lib/jobs';
import { audit } from '@/lib/audit';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * Where the worker reports back.
 *
 * A KEY_RECEIPT only counts as done when the worker says it read the receipt
 * back out of Vansale afterwards. "I pressed save" is not evidence that a
 * receipt exists, and the provisional credit must not come off on the strength
 * of it — if the save silently failed, the customer would lose credit for a
 * payment Vansale has no record of.
 */
export async function POST(req: Request) {
  const key = process.env.FLEET_API_KEY;
  if (!key || req.headers.get('x-fleet-key') !== key) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }

  let b: {
    worker?: string; jobId?: string; ok?: boolean; shadow?: boolean;
    receiptNo?: string; verified?: boolean; error?: string; result?: Record<string, unknown>;
  };
  try { b = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'bad json' }, { status: 400 }); }

  const jobId = String(b.jobId ?? '');
  if (!jobId) return NextResponse.json({ ok: false, error: 'jobId required' }, { status: 400 });

  const worker = String(b.worker ?? 'unknown').slice(0, 80);
  const receiptNo = String(b.receiptNo ?? '').trim();
  const shadow = b.shadow === true;
  const result = { ...(b.result ?? {}), ...(shadow ? { shadow: true } : {}) };

  const status = b.ok === true
    ? 'DONE'
    : b.error && /ไม่แน่ใจ|uncertain|unverified/i.test(b.error) ? 'NEEDS_CHECK' : 'FAILED';

  const job = await finishJob(jobId, { ok: b.ok === true, status, result, error: b.error });
  if (!job) {
    return NextResponse.json({ ok: false, error: 'job not claimed or already finished' }, { status: 409 });
  }

  let credited = false;
  if (job.kind === 'KEY_RECEIPT' && job.draft_id && b.ok === true && !shadow) {
    if (!receiptNo || b.verified !== true) {
      // Pressed save but could not prove it. Nothing is reversed, and a person
      // is pointed at it.
      await q(
        `update vansale_jobs set status = 'NEEDS_CHECK',
           error = 'คีย์แล้วแต่ยังยืนยันย้อนกลับไม่ได้ ต้องเข้าไปดูใน Vansale'
         where id = $1`, [jobId]);
    } else {
      const upd = await q<{ id: string }>(
        `update allocation_drafts
            set status = 'KEYED', keyed_by = $2, keyed_at = now(), vansale_receipt_no = $3
          where id = $1 and status = 'CONFIRMED'
          returning id`,
        [job.draft_id, 'bot:' + worker, receiptNo]
      );
      if (upd.length > 0) {
        // Only now does Vansale's own remaining credit include this payment,
        // so only now may the provisional credit come off.
        await q(
          `update provisional_credits
              set reversed_at = now(), reverse_reason = 'บอทคีย์ใบรับชำระเข้า Vansale แล้ว'
            where draft_id = $1 and reversed_at is null`,
          [job.draft_id]
        );
        credited = true;
      }
    }
  }

  await audit({
    actor: 'bot:' + worker,
    action: shadow ? 'shadow_receipt' : b.ok === true ? 'bot_keyed' : 'bot_failed',
    entity: 'vansale_job', entityId: jobId,
    after: { draftId: job.draft_id, receiptNo: receiptNo || null, verified: b.verified === true,
             shadow, credited, error: b.error ?? null },
  });

  await q1(
    `insert into worker_runs (worker, kind, ok, note, detail, finished_at)
     values ($1, $2::job_kind, $3, $4, $5::jsonb, now()) returning id`,
    [worker, job.kind, b.ok === true, shadow ? 'shadow' : 'live',
     JSON.stringify({ jobId, receiptNo: receiptNo || null, verified: b.verified === true })]
  );

  return NextResponse.json({ ok: true, credited, status });
}
