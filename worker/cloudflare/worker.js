/**
 * The pull, as a Cloudflare Worker.
 *
 * This exists because the first design needed a browser, a browser needs a
 * machine that is always on, and there is no such machine. Looking at Vansale
 * closely enough showed a browser was never needed: it is a form, a POST and
 * a link. What is left runs inside a free Worker on a schedule.
 *
 * It pulls. It does not key receipts back into Vansale - that part is not
 * written, and this does not pretend otherwise.
 */
import { makeVansale } from '../src/adapters/vansale.js';

async function pullOnce(env, reason) {
  const branches = (env.VANSALE_BRANCHES ?? env.VANSALE_BRANCH ?? '')
    .split(',').map((b) => b.trim()).filter(Boolean);
  if (branches.length === 0) throw new Error('ไม่ได้ตั้ง VANSALE_BRANCHES');

  const cfg = {
    vansale: {
      url: env.VANSALE_URL ?? 'https://kcpetroleum.posvansale.com',
      user: env.VANSALE_USER, pass: env.VANSALE_PASS,
      lookbackDays: Number(env.VANSALE_LOOKBACK_DAYS ?? 14),
      companyId: env.VANSALE_COMPANY_ID ?? '16',
    },
  };

  // One request per day per branch, so the lookback window and the number of
  // branches together decide whether this stays inside a Worker's subrequest
  // limit. 14 days across a few branches leaves plenty of room.
  const v = makeVansale(cfg);
  await v.open();

  const results = [];
  for (const branch of branches) {
    try {
      const got = await v.exportInvoices({ branch });
      const res = await fetch(env.FLEET_BASE_URL + '/api/vansale/invoices', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-fleet-key': env.FLEET_API_KEY },
        body: JSON.stringify({ csv: got.text, source: `worker:cloudflare:${reason}` }),
      });
      const body = await res.json().catch(() => ({ ok: false, error: 'ตอบกลับมาไม่ใช่ JSON' }));
      results.push({ branch, window: got.pulled, ...body });
    } catch (e) {
      // One branch failing must not stop the others: a van with a broken
      // report should not hold up every other branch's bills.
      results.push({ branch, ok: false, error: e.message });
    }
  }
  await v.close();
  return results;
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      pullOnce(env, 'cron').then(
        (r) => console.log('ดึงเสร็จ', JSON.stringify(r)),
        (e) => console.error('ดึงไม่สำเร็จ', e.message),
      ),
    );
  },

  /**
   * A way to run it by hand and read the result, so the first deploy can be
   * checked rather than assumed. Needs the same key the Fleet API uses, so the
   * address alone is not enough to trigger it.
   */
  async fetch(req, env) {
    if (new URL(req.url).pathname !== '/pull') return new Response('ok');
    if (req.headers.get('x-fleet-key') !== env.FLEET_API_KEY) {
      return new Response('ไม่ได้รับอนุญาต', { status: 401 });
    }
    try {
      return Response.json(await pullOnce(env, 'manual'));
    } catch (e) {
      return Response.json({ ok: false, error: e.message }, { status: 500 });
    }
  },
};
