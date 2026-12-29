/**
 * The whole pull, end to end: stand-in Vansale → HTTP adapter → the real
 * server → the real database.
 *
 * The earlier tests each proved one link. This one proves they join up, and
 * in particular that a downloaded export - markup, not a spreadsheet - comes
 * out of the far end as bills with the right figures against the right
 * companies, with the total row left out.
 */
import { writeFileSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { startFakeVansale, BILLS } from './fake-vansale.js';
import { build } from '../tools/from-curl.js';
import { makeVansale } from '../src/adapters/vansale.js';

let pass = 0, fail = 0;
const is = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? (pass++, console.log('  ok   ' + name))
     : (fail++, console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`));
};
const sql = (text) => execSync(
  `su -l pgtest -c "psql -h /tmp/pgrun -U postgres -d bot -At -c \\"${text.replace(/"/g, '\\\\"')}\\""`,
  { encoding: 'utf8' }).trim();

const CONFIG = new URL('../vansale-request.json', import.meta.url);
const fake = await startFakeVansale();
writeFileSync(CONFIG, JSON.stringify(build(fake.capture()).config, null, 2));

sql(`delete from vansale_invoices where document_no like 'SIA12612000%'`);

const cfg = {
  base: process.env.FLEET_BASE_URL,
  key: process.env.FLEET_API_KEY,
  vansale: { url: fake.base, user: 'bot', pass: 'right-pass', branch: 'A1', lookbackDays: 45 },
};

console.log('ดึงจริงผ่าน adapter → เซิร์ฟเวอร์ → ฐานข้อมูล');
const v = makeVansale(cfg);
await v.open();
const got = await v.exportInvoices({ branch: 'A1', from: '2026-12-01', to: '2026-12-15' });

is('ไฟล์ที่ได้เป็น HTML ไม่ใช่สเปรดชีตจริง', got.text.trimStart().startsWith('<html'), true);
is('Vansale ติด content type ของ Excel มาให้', got.contentType.includes('ms-excel'), true);
is('ค้นหาก่อนโหลดไฟล์ ไม่ใช่โหลดเฉย ๆ', fake.lastSearch()?.from, '2026-12-01');
is('ส่งประเภทเอกสารครบทั้งสองแบบ', fake.lastSearch()?.doctypes, '1,2');

const res = await fetch(cfg.base + '/api/vansale/invoices', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-fleet-key': cfg.key },
  body: JSON.stringify({ csv: got.text, source: 'worker:e2e' }),
});
const body = await res.json();

is('เซิร์ฟเวอร์รับไฟล์ HTML ได้', body.ok, true);
is('นำเข้าครบทุกบิล ไม่นับแถวรวม', body.saved, BILLS.length);
is('รหัสลูกค้าที่ไม่รู้จัก ถูกรายงานกลับ ไม่ทิ้งเงียบ', body.unknownCodes, ['ST99999']);

const n = sql(`select count(*) from vansale_invoices where document_no like 'SIA12612000%'`);
is('บิลอยู่ในฐานข้อมูลจริง', Number(n), BILLS.length);

const row = sql(`select amount||'|'||paid||'|'||outstanding||'|'||doc_date||'|'||credit_term_days
                 from vansale_invoices where document_no='SIA1261200001'`);
is('ยอดและวันที่ของบิลค้างชำระถูกต้อง', row, '20314.10|0.00|20314.10|2026-12-01|30');

const settled = sql(`select outstanding from vansale_invoices where document_no='SIA1261200002'`);
is('บิลที่ชำระแล้ว ยอดค้างเป็นศูนย์ ไม่ใช่เต็มจำนวน', settled, '0.00');

const total = sql(`select count(*) from vansale_invoices where document_no !~ '^SIA'`);
is('แถวรวมท้ายตารางไม่หลุดเข้ามาเป็นบิล', Number(total), 0);

// บิลผูกกับบริษัทผ่านรหัสลูกค้า ไม่ใช่ foreign key จึงเช็คว่ารหัสที่เก็บไว้
// ตรงกับบริษัทจริง และบิลของรหัสแปลกยังอยู่ให้เห็น ไม่ถูกยัดให้บริษัทใดบริษัทหนึ่ง
const linked = sql(`select count(*) from vansale_invoices i
                    join fleet_companies c on c.vansale_customer_code = i.customer_code
                    where i.document_no in ('SIA1261200001','SIA1261200002')`);
is('บิลผูกกับบริษัทถูกต้องผ่านรหัสลูกค้า', Number(linked), 2);
const stranger = sql(`select i.customer_code||'|'||(select count(*) from fleet_companies c
                        where c.vansale_customer_code = i.customer_code)
                      from vansale_invoices i where i.document_no='SIA1261200003'`);
is('บิลของรหัสที่ไม่รู้จัก เก็บรหัสเดิมไว้ ไม่ถูกยัดให้บริษัทอื่น', stranger, 'ST99999|0');

console.log('\nดึงซ้ำรอบสอง: ต้องอัปเดตทับ ไม่ใช่สร้างใหม่');
const again = await v.exportInvoices({ branch: 'A1', from: '2026-12-01', to: '2026-12-15' });
await fetch(cfg.base + '/api/vansale/invoices', {
  method: 'POST', headers: { 'content-type': 'application/json', 'x-fleet-key': cfg.key },
  body: JSON.stringify({ csv: again.text, source: 'worker:e2e' }),
});
is('จำนวนบิลเท่าเดิม', Number(sql(`select count(*) from vansale_invoices where document_no like 'SIA12612000%'`)), BILLS.length);

console.log('\nเซสชันหมดอายุกลางทาง');
fake.expireAll();
try {
  await v.exportInvoices({ branch: 'A1', from: '2026-12-01', to: '2026-12-15' });
  fail++; console.log('  FAIL ไม่ฟ้องว่าเซสชันหมดอายุ');
} catch (e) {
  is('ฟ้องว่าเซสชันหมดอายุ แทนที่จะส่งหน้า login เข้าไปเป็นข้อมูล', e.message.includes('หมดอายุ'), true);
}

rmSync(CONFIG, { force: true });
fake.stop();
console.log(`\nดึงจาก Vansale ครบวงจร: ${pass} ผ่าน, ${fail} ไม่ผ่าน`);
process.exit(fail ? 1 : 0);
