/**
 * The HTTP adapter against a stand-in Vansale.
 *
 * The stand-in copies the behaviour that was observed on the real site rather
 * than behaviour that would be convenient: a rejected login answers 200 with
 * the form again, the export link carries no parameters and serves whatever
 * the session last searched, and an expired session answers the export with
 * the login page - also 200. Each of those is a way a careless client reports
 * success while bringing back nothing, or the wrong thing.
 */
import { writeFileSync, rmSync } from 'node:fs';
import { makeVansale } from '../src/adapters/vansale.js';
import { parseCurl, inferMap, build } from '../tools/from-curl.js';
import { startFakeVansale } from './fake-vansale.js';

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
const base = fake.base;
const CAPTURE = fake.capture();

const CONFIG = new URL('../vansale-request.json', import.meta.url);


console.log('\n— อ่านคำขอที่จับมา —');
{
  const r = parseCurl(CAPTURE);
  is('ไม่เก็บคุกกี้ของคนที่จับไว้', 'cookie' in r.headers, false);
  is('เก็บ header อื่นไว้', r.headers['x-requested-with'], 'XMLHttpRequest');
  is('แยกช่องที่ซ้ำกันได้ครบ', r.fields.filter(([k]) => k === 'doctype[]').length, 2);
  const m = inferMap(r.fields);
  is('เดาช่องสาขาจากค่า ไม่ใช่จากชื่อ', m.map.branch, 'branch[]');
  is('เรียงวันเริ่ม-วันจบถูก', [m.map.from, m.map.to], ['date_start', 'date_end']);

  // ปฏิเสธดีกว่าเดาผิด
  const sameDay = inferMap([['b', 'A1'], ['d1', '2026-12-01'], ['d2', '2026-12-01']]);
  is('วันเริ่ม=วันจบ → ไม่ยอมเดา', sameDay.ok, false);
  const twoBranches = inferMap([['b1', 'A1'], ['b2', 'B2'], ['d1', '2026-12-01'], ['d2', '2026-12-15']]);
  is('เลือกสองสาขา → ไม่ยอมเดา', twoBranches.ok, false);
  const noDates = inferMap([['b', 'A1']]);
  is('ไม่มีวันที่ → ไม่ยอมเดา', noDates.ok, false);
}

console.log('\n— เข้าสู่ระบบ —');
const cfg = (over = {}) => ({
  vansale: { url: base, user: 'bot', pass: 'right-pass', branch: 'A1', lookbackDays: 45, ...over },
});

rmSync(CONFIG, { force: true });
await says('ยังไม่ได้จับคำขอ → ฟ้องชัด ไม่เดา', () => makeVansale(cfg()).open(), 'ไม่พบ');

writeFileSync(CONFIG, JSON.stringify(build(CAPTURE).config, null, 2));

await says('รหัสผ่านผิด → รู้ว่าไม่สำเร็จ ทั้งที่เว็บตอบ 200',
  () => makeVansale(cfg({ pass: 'wrong' })).open(), 'เข้าสู่ระบบ');

const v = makeVansale(cfg());
await v.open();
pass++; console.log('  ok   รหัสผ่านถูก → ผ่านด่าน csrf และเข้าได้');

console.log('\n— ดึงรายงาน —');
{
  const out = await v.exportInvoices({ branch: 'A7', from: '2026-11-02', to: '2026-11-30' });
  is('ส่งสาขาที่สั่ง ไม่ใช่สาขาตอนจับ', out.text.includes('>A7<'), true);
  is('ส่งช่วงวันที่ที่สั่ง', out.text.includes('ช่วง 2026-11-02..2026-11-30'), true);
  is('รู้ชนิดไฟล์ที่ได้มา', out.contentType.includes('ms-excel'), true);
  is('บอกกลับว่าดึงอะไรไป', out.pulled, { branch: 'A7', from: '2026-11-02', to: '2026-11-30' });

  const auto = await v.exportInvoices();
  is('ไม่ระบุช่วง → ใช้ค่าตั้งต้นและสาขาจาก env', auto.pulled.branch, 'A1');
  is('  ช่วงย้อนหลังกว้างพอให้บิลที่แก้ทีหลังกลับมาด้วย',
    (new Date(auto.pulled.to) - new Date(auto.pulled.from)) / 86400_000, 45);
}

console.log('\n— เซสชันหมดอายุ —');
{
  fake.expireAll();
  await says('หน้า login ที่มาพร้อม 200 ต้องไม่ถูกนับว่าสำเร็จ',
    () => v.exportInvoices({ branch: 'A1', from: '2026-12-01', to: '2026-12-15' }), 'หมดอายุ');
}

console.log('\n— เส้นทางของ Cloudflare: ส่งคำขอเข้ามาตรง ๆ ไม่อ่านไฟล์ —');
{
  // บน Cloudflare ไม่มีไฟล์ระบบให้อ่าน คำขอที่จับมาจึงถูกส่งเข้ามาเป็นค่า
  // เส้นทางนี้ต้องใช้ได้ทั้งที่ไม่มี vansale-request.json อยู่บนดิสก์เลย
  rmSync(CONFIG, { force: true });
  const injected = makeVansale(cfg(), build(CAPTURE).config);
  await injected.open();
  const out = await injected.exportInvoices({ branch: 'A3', from: '2026-10-01', to: '2026-10-31' });
  is('ทำงานได้โดยไม่ต้องมีไฟล์ config', out.text.includes('>A3<'), true);
  is('  ยังส่งช่วงวันที่ถูก', out.text.includes('ช่วง 2026-10-01..2026-10-31'), true);
  await says('คำขอที่ส่งเข้ามาไม่ครบ → ฟ้องทันที ไม่เดา',
    async () => makeVansale(cfg(), { search: { url: 'x' }, map: { branch: 'b' } }), 'map.from');
  writeFileSync(CONFIG, JSON.stringify(build(CAPTURE).config, null, 2));
}

console.log('\n— เขียนกลับเข้า Vansale ยังไม่ทำ —');
for (const [name, fn] of [['คีย์ใบรับชำระ', 'prepareReceipt'], ['บันทึก', 'saveReceipt'], ['อ่านกลับมายืนยัน', 'verifyReceipt']]) {
  await says(`${name} → ปฏิเสธ ไม่เดา`, () => v[fn]({}), 'ไม่เดา');
}

rmSync(CONFIG, { force: true });
fake.stop();
console.log(`\nadapter HTTP: ${pass} ผ่าน, ${fail} ไม่ผ่าน`);
process.exit(fail ? 1 : 0);
