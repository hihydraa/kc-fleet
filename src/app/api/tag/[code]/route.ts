import { NextResponse } from 'next/server';
import { q1 } from '@/lib/db';
import { audit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

/**
 * The one endpoint the forecourt screen calls when a tag is read.
 * GET /api/tag/<TID or EPC>   header: x-fleet-key
 *
 * Returns everything the screen needs in a single round trip, including
 * captured_at, so the screen can show how old the credit figure is instead of
 * presenting a stale number as live.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ code: string }> }
) {
  const key = process.env.FLEET_API_KEY;
  if (!key || req.headers.get('x-fleet-key') !== key) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const { code } = await params;
  const value = decodeURIComponent(code).trim().toUpperCase();

  const row = await q1(
    `select * from tag_lookup where upper(tid) = $1 or upper(epc) = $1 limit 1`,
    [value]
  );

  await audit({
    actor: 'forecourt',
    action: row ? 'tag_read' : 'tag_read_unknown',
    entity: 'vehicle_tag',
    entityId: value,
    after: row ? { plate: (row as { plate: string }).plate } : null,
  });

  if (!row) {
    // Unknown tag is a real operating case, not an error: staff still serves the
    // truck, the screen just has nothing to assert about its credit.
    return NextResponse.json({ found: false, code: value }, { status: 404 });
  }
  return NextResponse.json({ found: true, ...row });
}
