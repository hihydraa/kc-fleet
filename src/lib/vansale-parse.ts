/**
 * Parsing for the Vansale credit-invoice export.
 *
 * Pure functions, no database and no server imports, so the awkward parts
 * (Thai headers, Buddhist-era years, thousands separators) can be tested on
 * their own. Everything here is defensive: an export that changes column order
 * or gains a column must not silently land figures in the wrong field.
 */

export type InvoiceRow = {
  document_no: string;
  doc_date: string | null;
  customer_code: string;
  customer_name: string | null;
  branch: string | null;
  amount: number;
  paid: number;
  outstanding: number;
  payment_status: string | null;
  credit_term_days: number;
  overdue_days: number;
  doc_note: string | null;
};

type Field =
  | 'document_no' | 'doc_date' | 'customer_code' | 'customer_name' | 'branch'
  | 'amount' | 'paid' | 'outstanding' | 'payment_status'
  | 'credit_term_days' | 'overdue_days' | 'doc_note';

/**
 * Header text to field. Order matters: the first hint that matches a header
 * wins, so the more specific phrases come first. "ยอดค้างชำระ" must be tried
 * before "ยอดชำระ", or every outstanding balance would be read as an amount
 * already paid.
 */
const HINTS: { field: Field; any: string[] }[] = [
  { field: 'outstanding',      any: ['ยอดค้างชำระ', 'ค้างชำระ', 'คงค้าง', 'outstanding', 'balance'] },
  { field: 'paid',             any: ['ยอดชำระ', 'ชำระแล้ว', 'paid'] },
  { field: 'payment_status',   any: ['สถานะการชำระ', 'สถานะ', 'status'] },
  { field: 'credit_term_days', any: ['เครดิตเทอม', 'เทอม', 'credit term'] },
  { field: 'overdue_days',     any: ['เกินกำหนด', 'overdue'] },
  { field: 'document_no',      any: ['เลขที่เอกสาร', 'เลขที่บิล', 'เลขที่', 'document', 'doc no'] },
  { field: 'doc_date',         any: ['วันที่เอกสาร', 'วันที่', 'date'] },
  { field: 'customer_code',    any: ['รหัสลูกค้า', 'รหัส', 'customer code', 'code'] },
  { field: 'customer_name',    any: ['ชื่อลูกค้า', 'ชื่อ', 'customer'] },
  { field: 'branch',           any: ['สาขา', 'branch'] },
  { field: 'amount',           any: ['มูลค่า', 'จำนวนเงิน', 'ยอดรวม', 'amount', 'total'] },
  { field: 'doc_note',         any: ['หมายเหตุ', 'note', 'remark'] },
];

export function splitRow(line: string): string[] {
  const delim = line.includes('\t') ? '\t' : ',';
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { cur += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === delim && !quoted) {
      out.push(cur.trim()); cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

export function toNum(s: string | undefined): number {
  if (!s) return 0;
  const neg = /^\(.*\)$/.test(s.trim());           // (1,234.00) means -1234
  const v = Number(s.replace(/[(),\s฿]/g, '').replace(/[^\d.\-]/g, ''));
  if (!Number.isFinite(v)) return 0;
  return neg ? -Math.abs(v) : v;
}

/**
 * Thai exports mix Buddhist and Common era, and dd/mm and yyyy-mm-dd.
 * A year above 2400 can only be Buddhist, so convert it; anything else is
 * left alone rather than guessed at.
 */
export function toDate(s: string | undefined): string | null {
  if (!s) return null;
  const t = s.trim();
  let y: number, m: number, d: number;

  let mt = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (mt) { y = +mt[1]; m = +mt[2]; d = +mt[3]; }
  else {
    mt = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    if (!mt) return null;
    d = +mt[1]; m = +mt[2]; y = +mt[3];
  }
  if (y > 2400) y -= 543;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2200) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function mapHeader(header: string[]): Partial<Record<Field, number>> {
  const idx: Partial<Record<Field, number>> = {};
  const taken = new Set<number>();
  for (const hint of HINTS) {
    for (let i = 0; i < header.length; i++) {
      if (taken.has(i)) continue;
      const h = header[i].toLowerCase();
      if (hint.any.some((a) => h.includes(a.toLowerCase()))) {
        idx[hint.field] = i;
        taken.add(i);
        break;
      }
    }
  }
  return idx;
}

export type ParseResult =
  | { ok: false; error: string; header: string[] }
  | { ok: true; rows: InvoiceRow[]; skipped: number; header: string[] };

export function parseInvoiceExport(raw: string): ParseResult {
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return { ok: false, error: 'ต้องมีอย่างน้อยหัวตารางและข้อมูลหนึ่งแถว', header: [] };
  }
  const header = splitRow(lines[0]);
  const idx = mapHeader(header);

  // Require the money column too. Without it every amount would parse as 0 and
  // overwrite real figures with zeros, which reads as "fully paid".
  const missing = (
    [
      ['document_no', 'เลขที่เอกสาร'],
      ['customer_code', 'รหัสลูกค้า'],
      ['amount', 'มูลค่า'],
    ] as [Field, string][]
  )
    .filter(([f]) => idx[f] === undefined)
    .map(([, label]) => label);

  if (missing.length > 0) {
    return {
      ok: false,
      error: 'หาคอลัมน์ไม่เจอ: ' + missing.join(', '),
      header,
    };
  }

  const at = (c: string[], f: Field) => (idx[f] !== undefined ? c[idx[f]!] : undefined);
  const rows: InvoiceRow[] = [];
  let skipped = 0;

  for (const line of lines.slice(1)) {
    const c = splitRow(line);
    const document_no = (at(c, 'document_no') ?? '').trim();
    const customer_code = (at(c, 'customer_code') ?? '').trim();
    // A total row at the bottom of an export has no document number.
    if (!document_no || !customer_code) { skipped++; continue; }

    const amount = toNum(at(c, 'amount'));
    const paid = toNum(at(c, 'paid'));
    // Some exports omit the outstanding column; derive it rather than store 0,
    // which would read as "fully paid".
    const outstanding =
      idx.outstanding !== undefined ? toNum(at(c, 'outstanding')) : amount - paid;

    rows.push({
      document_no,
      doc_date: toDate(at(c, 'doc_date')),
      customer_code,
      customer_name: (at(c, 'customer_name') ?? '').trim() || null,
      branch: (at(c, 'branch') ?? '').trim() || null,
      amount, paid, outstanding,
      payment_status: (at(c, 'payment_status') ?? '').trim() || null,
      credit_term_days: Math.trunc(toNum(at(c, 'credit_term_days'))),
      overdue_days: Math.trunc(toNum(at(c, 'overdue_days'))),
      doc_note: (at(c, 'doc_note') ?? '').trim() || null,
    });
  }
  return { ok: true, rows, skipped, header };
}

export type CreditRow = {
  customer_code: string;
  credit_limit: number;
  credit_remaining: number;
  overdue_amount: number;
  overdue_days: number;
};

type CreditField = 'customer_code' | 'credit_limit' | 'credit_remaining' | 'overdue_amount' | 'overdue_days';

/** Same "ส่งออกเครดิตคงเหลือ" export as the /credit paste form, for the worker to post. */
const CREDIT_HINTS: { field: CreditField; any: string[] }[] = [
  { field: 'credit_remaining', any: ['คงเหลือ', 'remaining', 'balance'] },
  { field: 'credit_limit',     any: ['วงเงินเครดิต', 'วงเงิน', 'limit'] },
  { field: 'overdue_amount',   any: ['เกินกำหนด', 'ค้างชำระ', 'overdue'] },
  { field: 'overdue_days',     any: ['วัน', 'days'] },
  { field: 'customer_code',    any: ['รหัส', 'code', 'customer'] },
];

export type CreditParseResult =
  | { ok: false; error: string; header: string[] }
  | { ok: true; rows: CreditRow[]; header: string[] };

export function parseCreditExport(raw: string): CreditParseResult {
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return { ok: false, error: 'ต้องมีอย่างน้อยหัวตารางและข้อมูลหนึ่งแถว', header: [] };
  }
  const header = splitRow(lines[0]);
  const idx: Partial<Record<CreditField, number>> = {};
  const taken = new Set<number>();
  for (const hint of CREDIT_HINTS) {
    for (let i = 0; i < header.length; i++) {
      if (taken.has(i)) continue;
      const h = header[i].toLowerCase();
      if (hint.any.some((a) => h.includes(a.toLowerCase()))) {
        idx[hint.field] = i;
        taken.add(i);
        break;
      }
    }
  }
  if (idx.customer_code === undefined || idx.credit_remaining === undefined) {
    return { ok: false, error: 'หาคอลัมน์ไม่เจอ: รหัสลูกค้า, คงเหลือ', header };
  }

  const at = (c: string[], f: CreditField) => (idx[f] !== undefined ? c[idx[f]!] : undefined);
  const rows: CreditRow[] = [];
  for (const line of lines.slice(1)) {
    const c = splitRow(line);
    const customer_code = (at(c, 'customer_code') ?? '').trim();
    if (!customer_code) continue;
    rows.push({
      customer_code,
      credit_limit: toNum(at(c, 'credit_limit')),
      credit_remaining: toNum(at(c, 'credit_remaining')),
      overdue_amount: toNum(at(c, 'overdue_amount')),
      overdue_days: Math.trunc(toNum(at(c, 'overdue_days'))),
    });
  }
  return { ok: true, rows, header };
}
