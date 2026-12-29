/**
 * The adapter against the stand-in Vansale.
 *
 * What is worth testing here is not the happy path - it is every way the real
 * site can hand back something that looks like success.
 */
import { makeVansale, eachDay, toTsv } from '../src/adapters/vansale.js';
import { startFakeVansale, BILLS, BRANCHES } from './fake-vansale.js';

let pass = 0, fail = 0;
const is = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? (pass++, console.log('  ok   ' + name))
     : (fail++, console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`));
};
const says = async (name, fn, fragment) => {
  try { await fn(); fail++; console.log(`  FAIL ${name} — ไม่ได้ฟ้องอะไรเลย`); }
  catch (e) {
    const ok = e.message.includes(fragment);
    ok ? (pass++, console.log('  ok   ' + name))
       : (fail++, console.log(`  FAIL ${name}\n    ฟ้องว่า "${e.message}"\n    ควรมีคำว่า "${fragment}"`));
  }
};

const fake = await startFakeVansale();
const cfg = (over = {}) => ({
  vansale: {
    url: fake.base, user: 'bot', pass: 'right-pass',
    branch: 'A1', lookbackDays: 14, companyId: '16', ...over,
  },
});

console.log('— ช่วงวันที่ —');
is('นับวันแบบรวมปลายทั้งสองข้าง', eachDay('2026-12-01', '2026-12-03'), ['2026-12-01', '2026-12-02', '2026-12-03']);
is('วันเดียว ได้หนึ่งวัน', eachDay('2026-12-01', '2026-12-01').length, 1);
is('วันจบก่อนวันเริ่ม ได้ศูนย์วัน ไม่ใช่วนไม่รู้จบ', eachDay('2026-12-05', '2026-12-01').length, 0);
is('ข้ามเดือน', eachDay('2026-11-29', '2026-12-02').length, 4);

console.log('\n— เข้าสู่ระบบ —');
await says('รหัสผ่านผิด → รู้ว่าไม่สำเร็จ ทั้งที่เว็บตอบ 200',
  () => makeVansale(cfg({ pass: 'wrong' })).open(), 'เข้าสู่ระบบ');
await says('ไม่ได้ตั้งรหัสผ่าน → ฟ้องก่อนยิงเน็ต',
  () => makeVansale(cfg({ pass: '' })).open(), 'VANSALE_PASS');

const v = makeVansale(cfg());
await v.open();
pass++; console.log('  ok   รหัสผ่านถูก → ผ่านด่าน csrf และเข้าได้');

console.log('\n— รายชื่อสาขา —');
{
  const ids = await v.branches();
  is('แปลงรหัสสาขาเป็นเลข id ที่รายงานต้องการ', ids.get('A1'), '112');
  is('ได้ครบทุกสาขา', ids.size, BRANCHES.length);
  await says('สาขาที่ไม่มีอยู่ → ฟ้องพร้อมบอกว่ามีสาขาอะไรบ้าง',
    () => v.exportInvoices({ branch: 'ZZ', from: '2026-12-01', to: '2026-12-01' }), 'A1');
}

console.log('\n— ดึงรายงาน —');
{
  fake.asked.length = 0;
  const out = await v.exportInvoices({ branch: 'A1', from: '2026-12-01', to: '2026-12-08' });
  is('ถามทีละวัน ครบทุกวันในช่วง', fake.asked.length, 8);
  is('  ส่งเลข id ของสาขา ไม่ใช่รหัส', fake.asked[0].branch, '112,');
  is('  ขอเอกสารทั้งสองประเภท', fake.asked[0].type, 'SI,SJ,');
  is('ได้บิลครบตามที่มีในช่วงนั้น', out.rowCount, BILLS.length);
  is('บอกกลับว่าดึงอะไรไปกี่วัน', out.pulled, { branch: 'A1', from: '2026-12-01', to: '2026-12-08', days: 8 });

  const lines = out.text.split('\n');
  is('หัวตารางตรงกับที่คนคัดลอกจากหน้าจอ', lines[0].split('\t')[2], 'เลขที่เอกสาร');
  is('  จำนวนช่องเท่ากันทุกแถว', new Set(lines.map((l) => l.split('\t').length)).size, 1);
  is('  สาขาเขียนแบบเดียวกับในรายงาน', lines[1].split('\t')[0], 'A1 : V1 สาย มิเตอร์ 65');

  const span = await v.exportInvoices({ branch: 'A1', from: '2026-12-02', to: '2026-12-03' });
  is('ช่วงที่ไม่มีบิล ได้ศูนย์แถว ไม่ใช่ error', span.rowCount, 0);
}

console.log('\n— ค่าตั้งต้น —');
{
  const auto = await v.exportInvoices();
  is('ไม่ระบุช่วง → ใช้สาขาและช่วงย้อนหลังจาก env', auto.pulled.branch, 'A1');
  is('  ช่วงย้อนหลังกว้างพอให้บิลที่แก้ทีหลังกลับมาด้วย', auto.pulled.days, 15);
  await says('ช่วงเกิน 366 วัน → ฟ้องแบบเดียวกับที่หน้าเว็บฟ้อง',
    () => v.exportInvoices({ branch: 'A1', from: '2024-01-01', to: '2026-12-01' }), '366');
}

console.log('\n— ข้อความแปลก ๆ ในข้อมูล —');
{
  // แท็บหรือขึ้นบรรทัดใหม่ในชื่อลูกค้าจะทำให้คอลัมน์เลื่อนทั้งแถว
  const tsv = toTsv([{ receipt: 'X1', member_name: 'ร้าน\tก\nข', total: '1', amount: '0', balance: '1' }]);
  const row = tsv.split('\n')[1].split('\t');
  is('แท็บในชื่อลูกค้าไม่ทำให้คอลัมน์เลื่อน', row.length, 13);
  is('  ถูกแทนด้วยช่องว่างแทน', row[4], 'ร้าน ก ข');
  is('ค่าที่หายไปกลายเป็นช่องว่าง ไม่ใช่ undefined', toTsv([{}]).split('\n')[1].includes('undefined'), false);
}

console.log('\n— เซสชันหมดอายุกลางทาง —');
{
  fake.expireAll();
  await says('หน้า login ที่มาพร้อม 200 ต้องไม่ถูกนับว่าเป็นข้อมูล',
    () => v.exportInvoices({ branch: 'A1', from: '2026-12-01', to: '2026-12-01' }), 'หมดอายุ');
}

console.log('\n— เขียนกลับเข้า Vansale ยังไม่ทำ —');
for (const [name, fn] of [['คีย์ใบรับชำระ', 'prepareReceipt'], ['บันทึก', 'saveReceipt'],
                          ['อ่านกลับมายืนยัน', 'verifyReceipt'], ['ดึงวงเงิน', 'exportCredit']]) {
  await says(`${name} → ปฏิเสธ ไม่เดา`, () => v[fn]({}), 'ไม่เดา');
}

fake.stop();
console.log(`\nadapter: ${pass} ผ่าน, ${fail} ไม่ผ่าน`);
process.exit(fail ? 1 : 0);
