import { NextResponse } from 'next/server';
import { q } from '@/lib/db';
import { claimJobs, sweepExpired } from '@/lib/jobs';
import { workerSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * The worker's only way to get work.
 *
 * It polls outward, so the VPS needs no inbound port and KCP's network needs
 * no hole in it. The mode and the kill switch come back on every poll, so
 * turning the bot off in the admin page stops it within one cycle without
 * anyone touching the server.
 */
export async function POST(req: Request) {
  const key = process.env.FLEET_API_KEY;
  if (!key || req.headers.get('x-fleet-key') !== key) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }

  let body: { worker?: string; kinds?: string[]; max?: number };
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'bad json' }, { status: 400 }); }

  const worker = String(body.worker ?? '').slice(0, 80) || 'unknown';
  const settings = await workerSettings();

  await sweepExpired();

  // Switched off means no work, not "work quietly": the worker is told why so
  // it can say so in its own log rather than look broken.
  if (!settings.enabled) {
    return NextResponse.json({ ok: true, enabled: false, mode: settings.mode, jobs: [],
                               note: 'worker disabled from the admin page' });
  }

  const allowed = ['PULL_INVOICES', 'PULL_CREDIT', 'KEY_RECEIPT'];
  const kinds = (body.kinds ?? allowed).filter((k) => allowed.includes(k));
  const max = Math.min(10, Math.max(1, Number(body.max) || 3));
  const jobs = kinds.length ? await claimJobs(worker, kinds, max) : [];

  await q(
    `insert into worker_runs (worker, ok, note, detail)
     values ($1, true, 'claim', $2::jsonb)`,
    [worker, JSON.stringify({ asked: kinds, got: jobs.length, mode: settings.mode })]
  );

  return NextResponse.json({ ok: true, enabled: true, mode: settings.mode, jobs });
}
