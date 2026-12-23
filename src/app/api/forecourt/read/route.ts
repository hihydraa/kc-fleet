import { NextResponse } from 'next/server';
import { recordRead } from '@/lib/forecourt';
import { audit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

/**
 * What the RFID reader calls when it sees a tag.
 *
 * POST /api/forecourt/read   header: x-fleet-key
 *   { "pump": "A2", "tag": "E280116060000205..." }
 *
 * Deliberately dumb: the reader sends where it is and what it saw. Every
 * decision about credit happens here, so a reader never has to be updated when
 * a rule changes.
 */
export async function POST(req: Request) {
  const key = process.env.FLEET_API_KEY;
  if (!key || req.headers.get('x-fleet-key') !== key) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }
  let body: { pump?: string; tag?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: 'ต้องส่ง JSON' }, { status: 400 });
  }
  if (!body.pump || !body.tag) {
    return NextResponse.json({ ok: false, error: 'ต้องมี pump และ tag' }, { status: 400 });
  }

  const res = await recordRead(body.pump, body.tag);
  if (!res.ok) return NextResponse.json(res, { status: 404 });

  if (!res.repeat) {
    await audit({
      actor: 'reader', action: res.found ? 'pump_read' : 'pump_read_unknown',
      entity: 'pump_session', entityId: res.sessionId, after: { pump: body.pump, tag: body.tag },
    });
  }
  return NextResponse.json(res);
}
