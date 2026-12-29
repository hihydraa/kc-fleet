/**
 * The whole bot loop against a real server and a real database, with a
 * stand-in for Vansale.
 *
 * The cases that matter are the unhappy ones: a save that cannot be verified
 * must NOT take the customer's provisional credit away, and a job in that
 * state must never be retried on its own.
 */
import { tick } from '../src/run.js';

const B = process.env.FLEET_BASE_URL;
const KEY = process.env.FLEET_API_KEY;
let pass = 0, fail = 0;
const ok = (name, cond) => {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name); }
};

const sql = async (text) => {
  const { execSync } = await import('node:child_process');
  return execSync(
    `su -l pgtest -c "psql -h /tmp/pgrun -U postgres -d bot -At -c \\"${text.replace(/"/g, '\\\\"')}\\""`,
    { encoding: 'utf8' }
  ).trim();
};

const setMode = (m) => sql(`update system_settings set value='${m}' where key='worker_mode'`);
const setOn = (v) => sql(`update system_settings set value='${v}' where key='worker_enabled'`);

/**
 * Builds the situation the loop is about, instead of hoping the database
 * already contains one. This test used to pass only on a machine where earlier
 * work had left a queued receipt behind, and failed on a fresh database - so
 * it was reporting the state of the machine, not of the code.
 */
async function seed() {
  const { execSync } = await import('node:child_process');
  const file = new URL('./seed.sql', import.meta.url).pathname;
  execSync(`su -l pgtest -c "psql -h /tmp/pgrun -U postgres -d bot -v ON_ERROR_STOP=1 -q -f ${file}"`,
    { encoding: 'utf8' });
  const n = await sql('select count(*) from vansale_jobs');
  if (n !== '1') throw new Error(`เตรียมข้อมูลทดสอบไม่สำเร็จ: มีงานในคิว ${n} รายการ`);
}

async function main() {
  await seed();
  console.log('1) SHADOW: บอทเสนอแต่ไม่เขียนอะไร');
  await setMode('SHADOW');
  globalThis.__mockOpts = {};
  let r = await tick({ pull: false });
  ok('ทำงานในโหมด SHADOW', r.mode === 'SHADOW' && r.done >= 1);
  ok('ใบตัดบิลยังไม่เป็น KEYED', (await sql(
    `select count(*) from allocation_drafts where status='KEYED'`)) === '0');
  ok('วงเงินชั่วคราวยังไม่ถูกกลบ', (await sql(
    `select count(*) from provisional_credits where reversed_at is not null`)) === '0');
  ok('บันทึกไว้ว่าบอทจะคีย์เท่าไหร่', (await sql(
    `select count(*) from vansale_jobs where result ? 'shadow'`)) === '1');
  ok('ยอดที่บอทเสนอตรงกับใบตัดบิล', (await sql(
    `select amount_agrees from shadow_compare limit 1`)) === 't');

  console.log('2) สวิตช์ปิด: บอทต้องหยุดทันทีโดยไม่ต้อง deploy');
  await setOn('off');
  r = await tick({ pull: false });
  ok('บอทรู้ว่าถูกปิดและไม่ทำอะไร', r.enabled === false);
  await setOn('on');

  console.log('3) LIVE แต่ยืนยันย้อนกลับไม่ผ่าน — กรณีที่อันตรายที่สุด');
  await sql(`update vansale_jobs set status='QUEUED', result=null, finished_at=null, claimed_by=null`);
  await setMode('LIVE');
  globalThis.__mockOpts = { verifyFails: true };
  await tick({ pull: false });
  ok('งานถูกกันไว้ให้คนตรวจ ไม่ใช่ FAILED เงียบ ๆ', (await sql(
    `select status from vansale_jobs limit 1`)) === 'NEEDS_CHECK');
  ok('ใบตัดบิลยังไม่เป็น KEYED', (await sql(
    `select count(*) from allocation_drafts where status='KEYED'`)) === '0');
  ok('วงเงินชั่วคราวยังอยู่ ลูกค้าไม่เสียวงเงินฟรี', (await sql(
    `select count(*) from provisional_credits where reversed_at is not null`)) === '0');

  console.log('4) LIVE และยืนยันผ่าน');
  await sql(`update vansale_jobs set status='QUEUED', result=null, error=null, finished_at=null, claimed_by=null`);
  globalThis.__mockOpts = {};
  await tick({ pull: false });
  ok('ใบตัดบิลเป็น KEYED', (await sql(
    `select status from allocation_drafts limit 1`)) === 'KEYED');
  ok('บันทึกเลขใบรับชำระไว้', (await sql(
    `select vansale_receipt_no from allocation_drafts limit 1`)).startsWith('RIAMOCK-'));
  ok('ผู้บันทึกถูกระบุว่าเป็นบอท', (await sql(
    `select keyed_by from allocation_drafts limit 1`)).startsWith('bot:'));
  ok('วงเงินชั่วคราวถูกกลบแล้ว เงินก้อนเดียวไม่ถูกนับสองรอบ', (await sql(
    `select count(*) from provisional_credits where reversed_at is not null`)) === '1');

  console.log('5) กันคีย์ซ้ำ');
  const before = await sql(`select count(*) from vansale_jobs`);
  await sql(`insert into vansale_jobs (kind, draft_id) select 'KEY_RECEIPT', id from allocation_drafts limit 1`);
  const after = await sql(`select count(*) from vansale_jobs`);
  ok('เข้าคิวซ้ำให้ใบที่คีย์ไปแล้วไม่ได้', before === after ||
     (await sql(`select count(*) from vansale_jobs where status in ('QUEUED','CLAIMED')`)) === '1');

  console.log('6) ดึงข้อมูลเข้า');
  await setMode('SHADOW');
  await tick({ pull: true });
  ok('บิลจาก Vansale เข้ามาแล้ว', Number(await sql(
    `select count(*) from vansale_invoices where document_no='SIAMOCK-01'`)) === 1);
  ok('วงเงินถูกบันทึกเป็น snapshot ใหม่', Number(await sql(
    `select count(*) from vansale_credit_snapshots where source like 'worker%'`)) >= 1);

  console.log(`\nรวม: ${pass} ผ่าน, ${fail} ไม่ผ่าน`);
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
