import 'server-only';
import { q } from './db';

/** Header text in the Vansale export -> the field we store it in. */
const FIELD_HINTS: { field: 'code' | 'limit' | 'remaining' | 'overdue' | 'days'; any: string[] }[] = [
  { field: 'remaining', any: ['คงเหลือ', 'remaining', 'balance'] },
  { field: 'limit',     any: ['วงเงินเครดิต', 'วงเงิน', 'limit'] },
  { field: 'overdue',   any: ['เกินกำหนด', 'ค้างชำระ', 'overdue'] },
  { field: 'days',      any: ['วัน', 'days'] },
  { field: 'code',      any: ['รหัส', 'code', 'customer'] },
];

const toNum = (s: string) => {
  const v = Number(String(s ?? '').replace(/[,\s฿]/g, ''));
  return Number.isFinite(v) ? v : 0;
};

function splitRow(line: string): string[] {
  const d = line.includes('\t') ? '\t' : ',';
  return line.split(d).map((c) => c.trim().replace(/^"|"$/g, ''));
}

export type CreditImport =
  | { ok: false; reason: 'empty' | 'header'; header?: string[] }
  | { ok: true; rows: number; imported: number; unknownCodes: string[] };

/**
 * Imports the "ส่งออกเครดิตคงเหลือ" export, as CSV or TSV (copying straight
 * out of Excel gives TSV).
 *
 * Shared by the paste box on /credit and by the worker's endpoint on purpose.
 * Two copies of this parsing would drift, and the day they disagree is the day
 * the figure on screen depends on which route the file came in by.
 *
 * Rows whose customer code is not in fleet_companies are reported back rather
 * than dropped quietly: an unknown code usually means it was mistyped when the
 * company was set up.
 */
export async function importCreditCsv(raw: string, source: string): Promise<CreditImport> {
  const lines = String(raw ?? '').trim().split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return { ok: false, reason: 'empty' };

  const header = splitRow(lines[0]);
  const idx: Partial<Record<'code' | 'limit' | 'remaining' | 'overdue' | 'days', number>> = {};
  header.forEach((h, i) => {
    const low = h.toLowerCase();
    for (const hint of FIELD_HINTS) {
      if (idx[hint.field] !== undefined) continue;
      if (hint.any.some((a) => low.includes(a.toLowerCase()))) { idx[hint.field] = i; break; }
    }
  });
  if (idx.code === undefined || idx.remaining === undefined) {
    return { ok: false, reason: 'header', header };
  }

  const codes: string[] = [], limits: number[] = [], remains: number[] = [],
        overdues: number[] = [], days: number[] = [];

  for (const line of lines.slice(1)) {
    const c = splitRow(line);
    const code = c[idx.code]?.trim();
    if (!code) continue;
    codes.push(code);
    limits.push(idx.limit !== undefined ? toNum(c[idx.limit]) : 0);
    remains.push(toNum(c[idx.remaining]));
    overdues.push(idx.overdue !== undefined ? toNum(c[idx.overdue]) : 0);
    days.push(idx.days !== undefined ? Math.trunc(toNum(c[idx.days])) : 0);
  }
  if (codes.length === 0) return { ok: false, reason: 'empty' };

  const inserted = await q<{ code: string }>(
    `with incoming as (
       select * from unnest(
         $1::text[], $2::numeric[], $3::numeric[], $4::numeric[], $5::int[]
       ) as t(code, lim, remaining, overdue, days)
     )
     insert into vansale_credit_snapshots
       (company_id, credit_limit, credit_remaining, overdue_amount, overdue_days, source)
     select c.id,
            case when i.lim > 0 then i.lim else c.credit_limit end,
            i.remaining, i.overdue, i.days, $6
     from incoming i
     join fleet_companies c on c.vansale_customer_code = i.code
     returning (select vansale_customer_code from fleet_companies f where f.id = company_id) as code`,
    [codes, limits, remains, overdues, days, source]
  );

  const known = new Set(inserted.map((r) => r.code));
  return {
    ok: true, rows: codes.length, imported: inserted.length,
    unknownCodes: codes.filter((c) => !known.has(c)),
  };
}
