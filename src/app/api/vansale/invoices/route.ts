import { NextResponse } from 'next/server';
import { parseInvoiceExport, type InvoiceRow } from '@/lib/vansale-parse';
import { saveInvoices } from '@/lib/invoices';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Where the Vansale worker delivers what it exported.
 *
 * POST /api/vansale/invoices     header: x-fleet-key
 *   { "csv": "<the exported file, headers included>" }   or
 *   { "rows": [ … already parsed … ] }
 *
 * Accepts the raw export so the worker never has to understand the columns:
 * if Vansale changes the report, only the parser here changes, not whatever is
 * driving the browser.
 */
export async function POST(req: Request) {
  const key = process.env.FLEET_API_KEY;
  if (!key || req.headers.get('x-fleet-key') !== key) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }

  let body: { csv?: string; rows?: InvoiceRow[]; source?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: 'ต้องส่ง JSON' }, { status: 400 });
  }

  const source = (body.source ?? 'worker').slice(0, 60);
  let rows: InvoiceRow[];
  let skipped = 0;

  if (typeof body.csv === 'string') {
    const parsed = parseInvoiceExport(body.csv);
    if (!parsed.ok) {
      return NextResponse.json({ ok: false, error: parsed.error, header: parsed.header }, { status: 400 });
    }
    rows = parsed.rows;
    skipped = parsed.skipped;
  } else if (Array.isArray(body.rows)) {
    rows = body.rows;
  } else {
    return NextResponse.json({ ok: false, error: 'ต้องมี csv หรือ rows' }, { status: 400 });
  }

  const res = await saveInvoices(rows, source, 'worker');
  return NextResponse.json({ ok: true, ...res, skipped });
}
