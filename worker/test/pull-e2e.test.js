/**
 * The whole pull, end to end: stand-in Vansale → adapter → the real server →
 * the real database.
 *
 * The earlier suites each prove one link. This proves they join up, and that
 * the money check catches the one thing the source could not settle.
 */
import { execSync } from 'node:child_process';
import { startFakeVansale, BILLS } from './fake-vansale.js';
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

const B = process.env.FLEET_BASE_URL, KEY = process.env.FLEET_API_KEY;
const send = async (text) => {
  const res = await fetch(B + '/api/vansale/invoices', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-fleet-key': KEY },
    body: JSON.stringify({ csv: text, source: 'worker:e2e' }),
  });
  return res.json();
};

const cfg = (fake) => ({
  vansale: { url: fake.base, user: 'bot', pass: 'right-pass', branch: 'A1', lookbackDays: 14, companyId: '16' },
});

sql(`delete from vansale_invoices where document_no like 'SIA12612000%'`);

console.log('ดึงจริง: adapter → เซิร์ฟเวอร์ → ฐานข้อมูล');
const fake = await startFakeVansale();
const v = makeVansale(cfg(fake));
await v.open();
const got = await v.exportInvoices({ branch: 'A1', from: '2026-12-01', to: '2026-12-08' });
const body = await send(got.text);

is('เซิร์ฟเวอร์รับข้อมูลได้', body.ok, true);
is('นำเข้าครบทุกบิล', body.saved, BILLS.length);
is('รหัสลูกค้าที่ไม่รู้จัก ถูกรายงานกลับ ไม่ทิ้งเงียบ', body.unknownCodes, ['ST99999']);
is('บิลอยู่ในฐานข้อมูลจริง',
  Number(sql(`select count(*) from vansale_invoices where document_no like 'SIA12612000%'`)), BILLS.length);

is('บิลค้างชำระเต็มจำนวน อ่านถูก',
  sql(`select amount||'|'||paid||'|'||outstanding||'|'||doc_date||'|'||credit_term_days||'|'||overdue_days
       from vansale_invoices where document_no='SIA1261200001'`),
  '20314.10|0.00|20314.10|2026-12-01|30|2');
is('บิลที่ชำระแล้ว ยอดค้างเป็นศูนย์ ไม่ใช่เต็มจำนวน',
  sql(`select outstanding from vansale_invoices where document_no='SIA1261200002'`), '0.00');
is('บิลจ่ายบางส่วน แยกยอดจ่ายกับยอดค้างถูก',
  sql(`select amount||'|'||paid||'|'||outstanding from vansale_invoices where document_no='SIA1261200003'`),
  '1500.00|500.00|1000.00');
is('เกินกำหนดที่เขียนว่า "-" เก็บเป็นศูนย์ ไม่ใช่พัง',
  sql(`select overdue_days from vansale_invoices where document_no='SIA1261200002'`), '0');
is('บิลผูกกับบริษัทผ่านรหัสลูกค้า',
  Number(sql(`select count(*) from vansale_invoices i join fleet_companies c
              on c.vansale_customer_code = i.customer_code
              where i.document_no in ('SIA1261200001','SIA1261200002')`)), 2);

console.log('\nดึงซ้ำ: อัปเดตทับ ไม่สร้างใหม่');
await send((await v.exportInvoices({ branch: 'A1', from: '2026-12-01', to: '2026-12-08' })).text);
is('จำนวนบิลเท่าเดิม',
  Number(sql(`select count(*) from vansale_invoices where document_no like 'SIA12612000%'`)), BILLS.length);

console.log('\nคอลัมน์เงินสลับกัน: ด่านที่ตั้งไว้เพราะหน้าเว็บไม่ได้บอกว่าอันไหนคืออันไหน');
{
  const before = sql(`select amount||'|'||paid||'|'||outstanding from vansale_invoices where document_no='SIA1261200003'`);
  const swapped = await startFakeVansale({ swapMoney: true });
  const sv = makeVansale(cfg(swapped));
  await sv.open();
  const bad = await sv.exportInvoices({ branch: 'A1', from: '2026-12-01', to: '2026-12-08' });
  const res = await send(bad.text);

  is('ถูกปฏิเสธ ไม่ใช่รับเข้ามาเงียบ ๆ', res.ok, false);
  is('  บอกสาเหตุว่าคอลัมน์เงินสลับ', String(res.error ?? '').includes('สลับ'), true);
  is('  ตัวเลขในฐานข้อมูลไม่ถูกแตะต้อง',
    sql(`select amount||'|'||paid||'|'||outstanding from vansale_invoices where document_no='SIA1261200003'`), before);
  swapped.stop();
}

console.log('\nเซสชันหมดอายุกลางทาง');
{
  fake.expireAll();
  try {
    await v.exportInvoices({ branch: 'A1', from: '2026-12-01', to: '2026-12-01' });
    fail++; console.log('  FAIL ไม่ฟ้องว่าเซสชันหมดอายุ');
  } catch (e) {
    is('ฟ้องว่าหมดอายุ แทนที่จะส่งหน้า login เข้าไปเป็นข้อมูล', e.message.includes('หมดอายุ'), true);
  }
}

fake.stop();
console.log(`\nดึงจาก Vansale ครบวงจร: ${pass} ผ่าน, ${fail} ไม่ผ่าน`);
process.exit(fail ? 1 : 0);
