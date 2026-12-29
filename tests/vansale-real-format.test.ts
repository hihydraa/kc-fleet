/**
 * The parser against the real report, not an invented one.
 *
 * The header row and the rows below were read off KCP's own
 * รายงานตรวจสอบ > สถานะ ขายเชื่อ on 29 Dec 2026. Every earlier test used a
 * format I had guessed at; this is the one that says whether a real export
 * will import. Two things it pins down in particular: the customer name
 * column is headed just "ชื่อ", not "ชื่อลูกค้า", and the dates come out in
 * ค.ศ. already - so the Buddhist-year conversion must leave them alone.
 *
 * Customer names here are real KCP customers. They are kept because a name
 * with brackets in it is exactly the kind of thing that breaks column
 * splitting, and an invented one would not prove it.
 */
import { parseInvoiceExport } from '../src/lib/vansale-parse';

// หัวตารางและข้อมูลจริงที่อ่านมาจากหน้า รายงานตรวจสอบ > สถานะ ขายเชื่อ ของ KCP
const HEADER = '#\tลำดับที่\tสาขา\tวันที่\tเลขที่เอกสาร\tรหัสลูกค้า\tชื่อ\tประเภท\tมูลค่า\tยอดชำระ\tยอดค้างชำระ\tหมายเหตุเอกสาร\tสถานะการชำระ\tเครดิตเทอม (วัน)\tเกินกำหนด (วัน)';
const ROWS = [
  '\t1\tA1 : V1 สาย มิเตอร์ 65\t27/12/2026 15:02:59\tSIA1261200036\tST51176\tบ้านหนองโพธิ์\tยางตลาด\t23,232.00\t0.00\t23,232.00\t\tค้างชำระ\t0\t2',
  '\t9\tA6 : V6 สายมิเตอร์ 71\t28/12/2026 12:09:28\tSIA6261200042\tKN53010\tประนอม บ.หนองหิน KN53010\tกระนวน\t27,831.20\t8,131.20\t19,700.00\t\tค้างชำระ\t0\t1',
  '\t12\tA9 : V9 สายมิเตอร์ 69\t28/12/2026 07:24:25\tSIA9261200062\tST57307\tมิ่งมงคลพาณิชย์\tยางตลาด\t27,308.00\t0.00\t27,308.00\tเงินเชื่อ\tค้างชำระ\t0\t1',
  '\t5\tA5 : หน้าปั๊มมุกดาหาร\t27/12/2026 12:19:01\tSIA5261200016\t690003\tนางสาวสุจิตรา จำปาแดง(พนักงานแม่บ้าน)KCG\tมุกดาหาร\t100.00\t0.00\t100.00\t1กธ2788\tค้างชำระ\t0\t2',
];

// ParseResult แยกสองฝั่งด้วย ok แต่ TypeScript ไม่ narrow ให้ในนิพจน์เงื่อนไข
// จึงใช้ `in` ซึ่ง narrow ได้แน่นอน
type PR = ReturnType<typeof parseInvoiceExport>;
const rowsOf = (r: PR) => ('rows' in r ? r.rows : null);
const skippedOf = (r: PR) => ('skipped' in r ? r.skipped : -1);

let pass = 0, fail = 0;
const is = (n: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else { fail++; console.log(`  FAIL ${n}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); }
};

const r = parseInvoiceExport([HEADER, ...ROWS].join('\n'));
if (!r.ok) { console.log('  FAIL อ่านไฟล์ไม่ได้เลย:', JSON.stringify(r)); process.exit(1); }
const rows = r.rows;
is('อ่านได้ครบ 4 แถว', rows.length, 4);

const a = rows[0];
is('เลขที่เอกสาร', a.document_no, 'SIA1261200036');
is('วันที่ ค.ศ. ไม่ถูกลบ 543 ซ้ำ', a.doc_date, '2026-12-27');
is('รหัสลูกค้า', a.customer_code, 'ST51176');
is('ชื่อลูกค้า (หัวตารางจริงเขียนว่า "ชื่อ")', a.customer_name, 'บ้านหนองโพธิ์');
is('มูลค่า ตัดจุลภาคถูก', a.amount, 23232);
is('ยอดชำระ', a.paid, 0);
is('ยอดค้างชำระ ไม่ถูกสลับกับยอดชำระ', a.outstanding, 23232);
is('สถานะการชำระ', a.payment_status, 'ค้างชำระ');
is('เครดิตเทอม', a.credit_term_days, 0);
is('สาขา', a.branch, 'A1 : V1 สาย มิเตอร์ 65');

const b = rows[1];
is('แถวที่จ่ายบางส่วน: ยอดชำระ', b.paid, 8131.2);
is('แถวที่จ่ายบางส่วน: ยอดค้าง', b.outstanding, 19700);
is('ยอดค้าง + ยอดชำระ = มูลค่า', Math.round((b.paid! + b.outstanding!) * 100) / 100, b.amount);

is('หมายเหตุเอกสารไม่ไปปนกับเลขที่เอกสาร', rows[2].document_no, 'SIA9261200062');
is('รหัสลูกค้าที่เป็นตัวเลขล้วนก็อ่านได้', rows[3].customer_code, '690003');
is('ชื่อที่มีวงเล็บไม่ทำให้คอลัมน์เพี้ยน', rows[3].outstanding, 100);

// ไฟล์ที่ไม่มีคอลัมน์ # นำหน้า (บาง export ไม่มี)
const noHash = parseInvoiceExport(
  [HEADER.replace('#\t',''), ...ROWS.map((x) => x.replace(/^\t/, ''))].join('\n'));
is('ไฟล์ที่ไม่มีคอลัมน์ # ก็อ่านได้', noHash.ok && noHash.rows.length === 4, true);
if (noHash.ok) is('  และค่ายังตรง', noHash.rows[0].outstanding, 23232);


// ---------------------------------------------------------------------------
// แถวรวมท้ายตาราง
//
// เดิมคิดว่าแถวรวมดูออกเพราะไม่มีเลขที่เอกสาร ซึ่งผิด — Vansale รวมเซลล์ไว้
// พอไฟล์ถูกแบนออกมา ตัวเลขจะเลื่อนไปซ้ายแล้วไปตกใต้คอลัมน์เลขที่เอกสาร
// ผลคือมันถูกนำเข้าเป็นบิลที่มีเลขว่า "317,364.16" เจอตอนเอา export จริงมาลอง
// ---------------------------------------------------------------------------
{
  const withTotal = [
    HEADER,
    '\t1\tA1 : V1 สาย มิเตอร์ 65\t01/12/2026 11:09:44\tSIA1261200001\tST51132\tปั้มฉลองบริการ ST51132\tยางตลาด\t20,314.10\t20,314.10\t0.00\t\tชำระแล้ว\t0\t-',
    'รวมทั้งหมด\t\t\t\t317,364.16\t317,364.16\t0.00',
  ].join('\n');
  const t = parseInvoiceExport(withTotal);
  is('แถวรวมที่ตัวเลขเลื่อนมาตกใต้เลขที่เอกสาร ถูกข้าม', rowsOf(t)?.length ?? -1, 1);
  is('  และนับว่าข้ามไว้', skippedOf(t) >= 1, true);
  is('  บิลจริงยังเข้าปกติ', rowsOf(t)?.[0].document_no, 'SIA1261200001');

  // แบบที่ตัวเลขไปตกคอลัมน์ถูกต้อง (ไม่มีเลขที่เอกสาร) ก็ยังต้องข้ามเหมือนเดิม
  const aligned = [HEADER, 'รวมทั้งหมด\t\t\t\t\t\t\t\t317,364.16\t317,364.16\t0.00'].join('\n');
  const a = parseInvoiceExport(aligned);
  is('แถวรวมแบบคอลัมน์ตรง ก็ยังถูกข้าม', rowsOf(a)?.length ?? -1, 0);

  // เลขที่เอกสารจริงไม่มีจุดหรือจุลภาคอยู่แล้ว จึงไม่โดนกฎนี้เล่นงาน
  const normal = parseInvoiceExport([HEADER, ...ROWS].join('\n'));
  is('บิลปกติไม่ถูกข้ามโดยผิดพลาด', rowsOf(normal)?.length ?? -1, 4);
}

console.log(`\nรูปแบบไฟล์จริงจาก Vansale: ${pass} ผ่าน, ${fail} ไม่ผ่าน`);
process.exit(fail ? 1 : 0);
