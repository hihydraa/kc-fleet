/**
 * The real Vansale adapter - plain HTTP, no browser, and no scraping.
 *
 * The page's own source settled how this works, and it is better than the
 * route first taken. The search button does not send one request: it loops
 * over the chosen date range a day at a time, posting to
 * rp_status_creditandcredittax_order, and that endpoint answers with JSON.
 * The HTML table and the "ส่งออกข้อมูล" file are both rendered afterwards
 * from what the browser collected. So the file was never the source - it was
 * a picture of it.
 *
 * Reading the JSON instead removes the merged total row, the colspan, the
 * HTML entities, the Excel content type and the header-name matching. None of
 * those problems exist here.
 *
 * Reading is finished. Writing receipts back into Vansale is not: those
 * functions still throw, and deliberately.
 */
import { Session, readLoginForm } from '../http.js';

/** The document types of this report: ขายเชื่อ and ขายเชื่อ (ยกเว้นภาษี). */
const DOC_TYPES = ['SI', 'SJ'];

const notCaptured = (what) => {
  throw new Error(
    `ยังไม่ได้ทำส่วน "${what}" — ต้องดูโครงสร้างหน้าจริงก่อน ระบบไม่เดาให้`,
  );
};

export function makeVansale(cfg) {
  let session = null;
  let branchIds = null;                   // 'A1' -> '112'

  const base = () => cfg.vansale.url.replace(/\/+$/, '');
  const post = async (path, fields) => {
    const res = await session.fetch(base() + path, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'x-requested-with': 'XMLHttpRequest',
      },
      body: new URLSearchParams(fields),
    });
    if (!res.ok) throw new Error(`${path} ตอบกลับ HTTP ${res.status}`);
    const text = await res.text();
    // An expired session answers an ajax call with the login page, and with
    // 200. Checking the status alone would read that page as data.
    if (readLoginForm(text, base() + '/')) {
      throw new Error('เซสชัน Vansale หมดอายุระหว่างดึงข้อมูล');
    }
    return text;
  };

  return {
    name: 'vansale',

    async open() {
      if (!cfg.vansale.user || !cfg.vansale.pass) {
        throw new Error('VANSALE_USER / VANSALE_PASS ไม่ได้ตั้งค่า');
      }
      session = new Session();
      branchIds = null;

      const page = await session.fetch(base() + '/');
      const html = await page.text();

      // The password box names itself, and hidden fields - a CSRF token among
      // them - ride along untouched. Dropping one turns a good password into a
      // silent refusal.
      const form = readLoginForm(html, base() + '/');
      if (!form) throw new Error('หาแบบฟอร์มเข้าสู่ระบบในหน้า Vansale ไม่เจอ — หน้าเว็บอาจเปลี่ยน');

      const body = new URLSearchParams({ ...form.hidden });
      body.set(form.userField, cfg.vansale.user);
      body.set(form.passField, cfg.vansale.pass);

      const res = await session.fetch(form.action, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body,
      });

      // A rejected login comes back as the same form, with 200.
      if (readLoginForm(await res.text(), base() + '/')) {
        throw new Error('เข้าสู่ระบบ Vansale ไม่สำเร็จ — ตรวจ VANSALE_USER / VANSALE_PASS');
      }
    },

    async close() { session = null; branchIds = null; },

    /**
     * Branch code to the numeric id the report wants. The page asks Vansale
     * for this list rather than carrying the numbers around, and so does this:
     * an id is a row in somebody's database and will not survive a reorganised
     * branch list, whereas 'A1' is what people say out loud.
     */
    async branches() {
      if (branchIds) return branchIds;
      const text = await post('/rp_status_creditandcredittax/findBranch', {
        rtc_id: cfg.vansale.companyId,
      });
      let list;
      try { list = JSON.parse(text); }
      catch { throw new Error('รายชื่อสาขาที่ได้จาก Vansale ไม่ใช่ JSON'); }
      branchIds = new Map(list.map((b) => [String(b.co), String(b.id)]));
      if (branchIds.size === 0) throw new Error('Vansale ไม่คืนรายชื่อสาขาเลย');
      return branchIds;
    },

    /**
     * One pull. Vansale answers a day at a time, so this walks the range the
     * way the page does, and says how many days it asked for - a pull that
     * quietly covered one day instead of thirty should be visible.
     */
    async exportInvoices({ branch, from, to } = {}) {
      if (!session) throw new Error('ยังไม่ได้เข้าสู่ระบบ');
      const want = {
        branch: branch ?? cfg.vansale.branch,
        from: from ?? defaultFrom(cfg),
        to: to ?? today(),
      };
      if (!want.branch) throw new Error('ไม่ได้ระบุสาขา — ตั้ง VANSALE_BRANCH');

      const ids = await this.branches();
      const id = ids.get(want.branch);
      if (!id) {
        throw new Error(
          `ไม่รู้จักสาขา "${want.branch}" — สาขาที่มี: ${[...ids.keys()].join(', ')}`,
        );
      }

      const days = eachDay(want.from, want.to);
      if (days.length === 0) throw new Error(`ช่วงวันที่ไม่ถูกต้อง: ${want.from} ถึง ${want.to}`);
      if (days.length > 366) throw new Error('Vansale รับช่วงวันที่ได้ไม่เกิน 366 วัน');

      const rows = [];
      for (const day of days) {
        const text = await post('/rp_status_creditandcredittax/rp_status_creditandcredittax_order', {
          txt_branch: id + ',',              // the page sends a trailing comma
          txt_type: DOC_TYPES.join(',') + ',',
          txt_status: 'All',
          txt_creditterm: 'All',
          date_from: day,
        });
        let part;
        try { part = JSON.parse(text); }
        catch { throw new Error(`ข้อมูลวันที่ ${day} ที่ได้จาก Vansale ไม่ใช่ JSON`); }
        if (!Array.isArray(part)) throw new Error(`ข้อมูลวันที่ ${day} ไม่ใช่รายการ`);
        rows.push(...part);
      }

      return {
        text: toTsv(rows),
        contentType: 'application/json',
        rowCount: rows.length,
        pulled: { ...want, days: days.length },
      };
    },

    async exportCredit() { notCaptured('ดึงวงเงินเครดิตคงเหลือ'); },

    // ---- writing back into Vansale: not done, and not guessed ----
    async prepareReceipt() { notCaptured('ฟอร์มคีย์ใบรับชำระ'); },
    async saveReceipt() { notCaptured('บันทึกใบรับชำระ'); },
    async verifyReceipt() { notCaptured('อ่านใบรับชำระกลับมายืนยัน'); },
  };
}

/**
 * JSON to the same tab-separated shape a person gets by copying the table.
 *
 * Deliberately not a second import path. The pasted-table route is the one
 * people use and the one with the tests; funnelling the bot through it means
 * the two cannot drift apart, and that the checks written for one - unknown
 * customer codes, the money invariant - protect the other for free.
 */
export const TSV_HEADER = [
  'สาขา', 'วันที่', 'เลขที่เอกสาร', 'รหัสลูกค้า', 'ชื่อ', 'ประเภท',
  'มูลค่า', 'ยอดชำระ', 'ยอดค้างชำระ', 'หมายเหตุเอกสาร', 'สถานะการชำระ',
  'เครดิตเทอม (วัน)', 'เกินกำหนด (วัน)',
];

const clean = (v) => String(v ?? '').replace(/[\t\r\n]+/g, ' ').trim();

export function toTsv(rows) {
  const lines = [TSV_HEADER.join('\t')];
  for (const r of rows) {
    lines.push([
      clean(r.branch_code) + (r.branch_name ? ' : ' + clean(r.branch_name) : ''),
      clean(r.order_date),
      clean(r.receipt),
      clean(r.member_code),
      clean(r.member_name),
      clean(r.member_type),
      clean(r.total),            // มูลค่า
      clean(r.amount),           // ยอดชำระ
      clean(r.balance),          // ยอดค้างชำระ
      clean(r.remark),
      clean(r.status),
      clean(r.credit_term),
      clean(r.day),
    ].join('\t'));
  }
  return lines.join('\n');
}

const today = () => new Date().toISOString().slice(0, 10);

/** Overlapping window: a bill edited after it was pulled still comes back. */
function defaultFrom(cfg) {
  const days = Number(cfg.vansale.lookbackDays || 14);
  return new Date(Date.now() - days * 86400_000).toISOString().slice(0, 10);
}

export function eachDay(from, to) {
  const out = [];
  const start = new Date(from + 'T00:00:00Z');
  const end = new Date(to + 'T00:00:00Z');
  if (Number.isNaN(+start) || Number.isNaN(+end) || start > end) return out;
  for (let d = start; d <= end; d = new Date(+d + 86400_000)) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}
