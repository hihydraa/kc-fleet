import { NextResponse } from 'next/server';
import { importCreditCsv } from '@/lib/credit-import';
import { audit } from '@/lib/audit';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Where the worker delivers the credit export.
 *
 * Same parser as the paste box on /credit, so both routes always agree.
 */
export async function POST(req: Request) {
  const key = process.env.FLEET_API_KEY;
  if (!key || req.headers.get('x-fleet-key') !== key) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }
  let body: { csv?: string; source?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'bad json' }, { status: 400 }); }

  const source = String(body.source ?? 'worker').slice(0, 60);
  const res = await importCreditCsv(String(body.csv ?? ''), source);
  await audit({
    actor: source, action: res.ok ? 'import' : 'import_failed',
    entity: 'credit_snapshot', after: res as unknown as Record<string, unknown>,
  });
  return NextResponse.json(res, { status: res.ok ? 200 : 400 });
}
