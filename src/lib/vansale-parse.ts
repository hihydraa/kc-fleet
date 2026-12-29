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

/**
 * Vansale's "ส่งออกข้อมูล" does not produce a real spreadsheet. Like a lot of
 * PHP reporting, it sends an HTML table with a spreadsheet's content type, so
 * Excel opens it and a text editor shows markup. Pasting the on-screen table
 * gives tab-separated text; downloading the same report gives markup. Both
 * have to arrive here and come out the same.
 *
 * colspan is expanded rather than collapsed, which puts the total row's
 * figures under the columns they were drawn beneath and leaves the document
 * number blank - exactly the shape the total-row guard was written for.
 */
const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#160': ' ',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    const key = name.toLowerCase();
    if (ENTITIES[key] !== undefined) return ENTITIES[key];
    if (key.startsWith('#x')) return String.fromCodePoint(parseInt(key.slice(2), 16));
    if (key.startsWith('#')) return String.fromCodePoint(parseInt(key.slice(1), 10));
    return whole;
  });
}

export function looksLikeHtml(raw: string): boolean {
  const head = raw.slice(0, 4000).toLowerCase();
  return head.includes('<table') || head.includes('<!doctype html') || head.includes('<html');
}

/** Flattens the richest table in an HTML document to tab-separated lines. */
export function flattenHtmlTable(raw: string): string {
  const withoutNoise = raw
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, ' ');

  const tables = withoutNoise.match(/<table\b[\s\S]*?<\/table>/gi) ?? [];
  let best: string[] = [];

  for (const table of tables) {
    const lines: string[] = [];
    for (const rowMatch of table.match(/<tr\b[\s\S]*?<\/tr>/gi) ?? []) {
      const cells: string[] = [];
      const cellRe = /<(td|th)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
      let cell: RegExpExecArray | null;
      while ((cell = cellRe.exec(rowMatch)) !== null) {
        const span = Number(/colspan\s*=\s*["']?(\d+)/i.exec(cell[2])?.[1] ?? 1);
        const text = decodeEntities(cell[3].replace(/<[^>]*>/g, ' '))
          .replace(/\s+/g, ' ')
          .trim();
        cells.push(text);
        // The cells this one spans over. Written as empty so later columns
        // keep their position instead of sliding left.
        for (let i = 1; i < Math.min(span, 40); i++) cells.push('');
      }
      if (cells.some((c) => c.length > 0)) lines.push(cells.join('\t'));
    }
    if (lines.length > best.length) best = lines;
  }
  return best.join('\n');
}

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
  | { ok: true; rows: InvoiceRow[]; skipped: number; header: string[]; inconsistent: number };

/**
 * มูลค่า should equal ยอดชำระ + ยอดค้างชำระ.
 *
 * This exists because of a question the source could not answer. Vansale's
 * JSON calls the three money fields total, amount and balance. balance is
 * plainly the outstanding one, but which of total and amount is the invoice
 * value and which is the sum paid cannot be told apart from a bill that has
 * been paid in full - and every bill in the sample was. Rather than guess, the
 * natural reading is used and this checks it against arithmetic, on every
 * import, from either route.
 *
 * A swap is not a subtle error in its consequences: it would make a part-paid
 * bill look like a bill for the amount already received. It is subtle in its
 * appearance, which is why it is worth arithmetic rather than a careful look.
 */
function moneyFit(rows: InvoiceRow[]): { normal: number; swapped: number; off: number } {
  let normal = 0, swapped = 0, off = 0;
  for (const r of rows) {
    // Full payment satisfies both readings, so it says nothing either way.
    if (r.outstanding === 0) continue;
    const asRead = Math.abs(r.amount - (r.paid + r.outstanding)) <= 0.01;
    const asSwapped = Math.abs(r.paid - (r.amount + r.outstanding)) <= 0.01;
    if (asRead) normal++;
    else if (asSwapped) swapped++;
    else off++;
  }
  return { normal, swapped, off };
}

export function parseInvoiceExport(input: string): ParseResult {
  // A downloaded export is markup; a pasted table is text. Both land here.
  const raw = looksLikeHtml(input) ? flattenHtmlTable(input) : input;
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return {
      ok: false,
      header: [],
      error: looksLikeHtml(input)
        ? 'อ่านไฟล์ที่ดาวน์โหลดมาไม่ได้ — เป็น HTML แต่ไม่พบตารางข้อมูลข้างใน'
        : 'ต้องมีอย่างน้อยหัวตารางและข้อมูลหนึ่งแถว',
    };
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
    if (!document_no || !customer_code) { skipped++; continue; }

    // The total row at the bottom of the export. It was assumed to be
    // recognisable by having no document number, which was wrong: Vansale
    // merges its cells, so once the file is flattened the figures slide left
    // and land under เลขที่เอกสาร. It then imported as a bill numbered
    // "317,364.16". Caught by importing a real export rather than one I had
    // written myself.
    const firstCell = c.find((x) => x.trim().length > 0)?.trim() ?? '';
    if (/^(รวม|ยอดรวม|สรุป|total|grand\s*total)/i.test(firstCell)) { skipped++; continue; }

    // A document number never contains a thousands separator or a decimal
    // point; a money figure that has slid into this column always does.
    if (/[,.]/.test(document_no)) { skipped++; continue; }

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
  const fit = moneyFit(rows);
  if (fit.swapped > fit.normal && fit.swapped > 0) {
    return {
      ok: false,
      header,
      error:
        `คอลัมน์เงินสลับกัน: มี ${fit.swapped} บิลที่ "ยอดชำระ" เท่ากับ มูลค่า + ยอดค้างชำระ ` +
        'ซึ่งเป็นไปไม่ได้ ระบบหยุดนำเข้าเพื่อไม่ให้ตัวเลขผิดเข้าฐานข้อมูล',
    };
  }

  return { ok: true, rows, skipped, header, inconsistent: fit.off };
}
