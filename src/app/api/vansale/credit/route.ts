import { NextResponse } from 'next/server';
import { parseCreditExport, type CreditRow } from '@/lib/vansale-parse';
import { saveCreditSnapshots } from '@/lib/credit-snapshots';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Where the Vansale worker delivers the "ส่งออกเครดิตคงเหลือ" export —
 * the same report a person otherwise pastes into the /credit page.
 *
 * POST /api/vansale/credit     header: x-fleet-key
 *   { "csv": "<the exported file, headers included>" }   or
 *   { "rows": [ … already parsed … ] }
 */
export async function POST(req: Request) {
  const key = process.env.FLEET_API_KEY;
  if (!key || req.headers.get('x-fleet-key') !== key) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }

  let body: { csv?: string; rows?: CreditRow[] };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: 'ต้องส่ง JSON' }, { status: 400 });
  }

  let rows: CreditRow[];
  if (typeof body.csv === 'string') {
    const parsed = parseCreditExport(body.csv);
    if (!parsed.ok) {
      return NextResponse.json({ ok: false, error: parsed.error, header: parsed.header }, { status: 400 });
    }
    rows = parsed.rows;
  } else if (Array.isArray(body.rows)) {
    rows = body.rows;
  } else {
    return NextResponse.json({ ok: false, error: 'ต้องมี csv หรือ rows' }, { status: 400 });
  }

  const res = await saveCreditSnapshots(rows, 'worker');
  return NextResponse.json({ ok: true, ...res });
}
