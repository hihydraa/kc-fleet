'use server';

import { revalidatePath } from 'next/cache';
import { q } from '@/lib/db';
import { audit } from '@/lib/audit';
import { requireEditor } from '@/lib/auth';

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

/**
 * Takes the "ส่งออกเครดิตคงเหลือ" export from Vansale, pasted as CSV or TSV
 * (copying straight out of Excel gives TSV). Rows whose customer code is not in
 * fleet_companies are reported back rather than silently dropped — an unknown
 * code usually means the code was mistyped when the company was set up.
 */
export async function importSnapshots(fd: FormData) {
  const me = await requireEditor();
  const raw = String(fd.get('csv') ?? '').trim();
  if (!raw) return;

  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return;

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
    await audit({ actor: me.username, action: 'import_failed', entity: 'credit_snapshot', after: { header } });
    revalidatePath('/credit');
    return;
  }

  const codes: string[] = [];
  const limits: number[] = [];
  const remains: number[] = [];
  const overdues: number[] = [];
  const days: number[] = [];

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
  if (codes.length === 0) return;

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
            i.remaining, i.overdue, i.days, 'csv'
     from incoming i
     join fleet_companies c on c.vansale_customer_code = i.code
     returning (select vansale_customer_code from fleet_companies f where f.id = company_id) as code`,
    [codes, limits, remains, overdues, days]
  );

  const known = new Set(inserted.map((r) => r.code));
  const unknown = codes.filter((c) => !known.has(c));
  await audit({
    actor: me.username,
    action: 'import',
    entity: 'credit_snapshot',
    after: { rows: codes.length, imported: inserted.length, unknownCodes: unknown },
  });
  revalidatePath('/credit');
  revalidatePath('/');
}
