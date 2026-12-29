/**
 * Everything the worker needs, from the environment.
 *
 * No credential is ever written in this repository. The Vansale login lives
 * only in the VPS's own environment file, and it should be a service account
 * of its own - not a person's login - so that when something odd turns up in
 * Vansale it is obvious whether a person or the bot did it.
 */
export const cfg = {
  base:      must('FLEET_BASE_URL'),        // https://kc-fleet.vercel.app
  key:       must('FLEET_API_KEY'),
  name:      process.env.WORKER_NAME || 'vps-1',
  vansale: {
    url:      process.env.VANSALE_URL  || 'https://kcpetroleum.posvansale.com',
    user:     process.env.VANSALE_USER || '',
    pass:     process.env.VANSALE_PASS || '',
    branch:   process.env.VANSALE_BRANCH || '',          // รหัสสาขา เช่น A1
    lookbackDays: Number(process.env.VANSALE_LOOKBACK_DAYS || 14),
    // Vansale asks which company's branches to list; the report page carries
    // this value, so it is a setting rather than a number written into code.
    companyId: process.env.VANSALE_COMPANY_ID || '16',
  },
  adapter:   process.env.WORKER_ADAPTER || 'vansale',   // 'mock' in tests
  pullEvery: Number(process.env.PULL_MINUTES || 60),
  pollEvery: Number(process.env.POLL_SECONDS || 30),
  headless:  process.env.HEADFUL !== '1',
};

function must(name) {
  const v = process.env[name];
  if (!v) {
    console.error(`[worker] ${name} ไม่ได้ตั้งค่า — ดู worker/README.md`);
    process.exit(1);
  }
  return v;
}
