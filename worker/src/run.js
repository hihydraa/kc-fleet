import { cfg } from './config.js';
import { api } from './api.js';
import { makeMock } from './adapters/mock.js';
import { makeVansale } from './adapters/vansale.js';

const log = (...a) => console.log(new Date().toISOString(), '[worker]', ...a);

function makeAdapter() {
  return cfg.adapter === 'mock' ? makeMock(globalThis.__mockOpts ?? {}) : makeVansale(cfg);
}

/**
 * One pass.
 *
 * The mode comes from the server on every claim, so the bot cannot decide for
 * itself that it is allowed to write. If the server says SHADOW, it stops
 * before save even if this machine is configured otherwise.
 */
export async function tick({ pull } = { pull: false }) {
  const kinds = ['KEY_RECEIPT'];
  const { enabled, mode, jobs, note } = await api.claim(kinds, 3);
  if (!enabled) { log('ปิดอยู่:', note ?? ''); return { enabled: false, done: 0 }; }

  if (!pull && jobs.length === 0) return { enabled, mode, done: 0 };

  const vs = makeAdapter();
  let done = 0;
  try {
    await vs.open();

    if (pull) {
      // Reading is safe in either mode: nothing is written to Vansale.
      try {
        const got = await vs.exportInvoices();
        const r = await api.invoices(got.text);
        // Saying which branch and window were pulled, because "ดึงบิลแล้ว 0 บิล"
        // is otherwise impossible to tell apart from pulling the wrong period.
        const w = got.pulled ? ` [${got.pulled.branch} ${got.pulled.from}..${got.pulled.to}]` : '';
        log('ดึงบิลแล้ว' + w, JSON.stringify(r).slice(0, 200));
      } catch (e) { log('ดึงบิลไม่สำเร็จ:', e.message); }
      try {
        const got = await vs.exportCredit();
        const r = await api.credit(got.text);
        log('ดึงวงเงินแล้ว', JSON.stringify(r).slice(0, 200));
      } catch (e) { log('ดึงวงเงินไม่สำเร็จ:', e.message); }
    }

    for (const job of jobs) {
      try {
        const prepared = await vs.prepareReceipt(job);

        if (mode !== 'LIVE') {
          // Filled the form, pressing nothing. Reporting what is actually on
          // screen is the whole value of shadow mode.
          await api.result({
            jobId: job.id, ok: true, shadow: true,
            result: { wouldReceiptFor: prepared.amount, wouldInvoices: prepared.invoices.join(', ') },
          });
          log('SHADOW: จะคีย์', prepared.amount, 'บาท', prepared.invoices.join(','));
          done++;
          continue;
        }

        let receiptNo;
        try {
          receiptNo = await vs.saveReceipt(job, prepared);
        } catch (e) {
          // Save threw. It may still have gone through, so this is never
          // retried automatically - a person goes and looks.
          await api.result({
            jobId: job.id, ok: false,
            error: 'กดบันทึกแล้วเกิดข้อผิดพลาด ไม่แน่ใจว่าบันทึกสำเร็จหรือไม่: ' + e.message,
          });
          log('บันทึกล้มเหลว ส่งให้คนตรวจ:', e.message);
          continue;
        }

        const verified = await vs.verifyReceipt(receiptNo, prepared.amount);
        await api.result({
          jobId: job.id, ok: verified, receiptNo, verified,
          error: verified ? undefined
            : 'บันทึกแล้วแต่อ่านย้อนกลับไม่เจอหรือยอดไม่ตรง ไม่แน่ใจ ต้องเข้าไปดู',
          result: { receiptNo, amount: prepared.amount, invoices: prepared.invoices.join(', ') },
        });
        log(verified ? 'คีย์และยืนยันแล้ว ' + receiptNo : 'คีย์แล้วแต่ยืนยันไม่ได้ ' + receiptNo);
        done++;
      } catch (e) {
        await api.result({ jobId: job.id, ok: false, error: e.message });
        log('งานล้มเหลว:', e.message);
      }
    }
  } finally {
    await vs.close();
  }
  return { enabled, mode, done };
}

async function main() {
  const once = process.argv.includes('--once');
  log('เริ่มทำงาน', cfg.name, '→', cfg.base, '· adapter:', cfg.adapter);
  let lastPull = 0;

  do {
    const pull = Date.now() - lastPull > cfg.pullEvery * 60_000;
    try {
      const r = await tick({ pull });
      if (pull && r.enabled) lastPull = Date.now();
    } catch (e) {
      // Never exits on error: a worker that dies on a network blip is a worker
      // that is quietly off for the rest of the week.
      log('รอบนี้ล้มเหลว:', e.message);
    }
    if (!once) await new Promise((r) => setTimeout(r, cfg.pollEvery * 1000));
  } while (!once);
}

if (process.argv[1] && process.argv[1].endsWith('run.js')) main();
