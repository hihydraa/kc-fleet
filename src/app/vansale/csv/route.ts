import { NextRequest } from 'next/server';
import { requireEditor } from '@/lib/auth';
import { receiptTodo, ready, buildCsv } from '@/lib/vansale-receipt';

export const dynamic = 'force-dynamic';

/**
 * The file accounting uploads to Vansale.
 *
 * `one=1` returns only the first row. The first time this file is ever used
 * nobody knows whether Vansale will accept the encoding or the number format,
 * and finding that out with one small bill is much cheaper than finding it out
 * with a day's worth - Vansale rejects a file as a whole.
 */
export async function GET(req: NextRequest) {
  await requireEditor();
  const sp = req.nextUrl.searchParams;
  const type = sp.get('type') === 'SJ' ? 'SJ' : 'SI';
  const rows = ready(await receiptTodo(), type);
  const take = sp.get('one') === '1' ? rows.slice(0, 1) : rows;

  const stamp = new Date().toISOString().slice(0, 10);
  const name = `vansale-${type === 'SJ' ? 'rj' : 'ri'}-${stamp}${take.length === 1 && rows.length > 1 ? '-ทดสอบ1บรรทัด' : ''}.csv`;

  return new Response(buildCsv(take), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
      'cache-control': 'no-store',
    },
  });
}
