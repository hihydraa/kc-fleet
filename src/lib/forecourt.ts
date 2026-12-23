import 'server-only';
import { q, q1 } from './db';

export type TagHit = {
  tid: string; epc: string; vehicle_id: string; plate: string;
  company_id: string; company_name: string; vansale_customer_code: string;
  credit_limit: string; available: string; overdue_amount: string;
  overdue_days: number; credit_status: string; captured_at: string | null;
  vehicle_status: string;
};

/** Look a tag up by either identifier. The reader may report either. */
export function findByTag(code: string) {
  return q1<TagHit>(
    `select * from tag_lookup where upper(tid) = $1 or upper(epc) = $1 limit 1`,
    [code.trim().toUpperCase()]
  );
}

/**
 * Record an arrival at a nozzle.
 *
 * A read that matches nothing is still recorded. An unknown tag at the pump is
 * an operating fact someone has to be able to look up afterwards, not an error
 * to drop on the floor.
 */
export async function recordRead(pumpCode: string, tagCode: string) {
  const point = await q1<{ id: string }>(
    `select id from pump_points where code = $1 and active`,
    [pumpCode.trim().toUpperCase()]
  );
  if (!point) return { ok: false as const, error: 'ไม่รู้จักหัวจ่าย ' + pumpCode };

  const hit = await findByTag(tagCode);

  // Debounce: the same tag at the same nozzle within a minute is one arrival,
  // not many. Readers report continuously while a tag sits in the field.
  const live = await q1<{ id: string; tag_code: string }>(
    `select id, tag_code from pump_sessions
     where pump_point_id = $1 and status in ('READING','FILLING')
     order by started_at desc limit 1`,
    [point.id]
  );
  if (live && live.tag_code?.toUpperCase() === tagCode.trim().toUpperCase()) {
    return { ok: true as const, sessionId: live.id, repeat: true, found: Boolean(hit) };
  }

  const row = await q1<{ id: string }>(
    `insert into pump_sessions (
       pump_point_id, vehicle_id, company_id, tag_code, plate,
       credit_status_at_read, available_at_read, captured_at_read)
     values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
    [
      point.id,
      hit?.vehicle_id ?? null,
      hit?.company_id ?? null,
      tagCode.trim().toUpperCase(),
      hit?.plate ?? null,
      hit?.credit_status ?? 'UNKNOWN',
      hit ? Number(hit.available) : null,
      hit?.captured_at ?? null,
    ]
  );
  return { ok: true as const, sessionId: row!.id, repeat: false, found: Boolean(hit) };
}
