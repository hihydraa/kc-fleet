/**
 * The real Vansale adapter - over plain HTTP, no browser.
 *
 * Looking at the actual pages settled a design question. Vansale is a
 * server-rendered PHP app: the login is a form, the report search is one POST,
 * and "ส่งออกข้อมูล" is an ordinary link that re-uses whatever the session
 * last searched for. Nothing needs a rendering engine, so this runs anywhere
 * fetch runs - including a Cloudflare Worker, which is why no VPS is needed.
 *
 * Reading is finished. Writing receipts back into Vansale is not: those
 * functions still throw, and deliberately. Reading a report wrong wastes a
 * pull; keying a receipt wrong puts a wrong number in the books.
 */
import { Session, readLoginForm } from '../http.js';

const CONFIG = new URL('../../vansale-request.json', import.meta.url);

const notCaptured = (what) => {
  throw new Error(
    `ยังไม่ได้จับคำขอของ "${what}" — ระบบไม่เดาให้ ดู worker/README.md หัวข้อการจับคำขอ`,
  );
};

/**
 * `captured` is the request read off the real site (see tools/from-curl.js).
 * It can be handed in - which is how this runs on Cloudflare, where there is
 * no file system - or left out, in which case it is read from disk.
 */
export function makeVansale(cfg, captured = null) {
  let session = null;
  let request = captured ? check(captured) : null;

  function check(req) {
    for (const key of ['branch', 'from', 'to']) {
      if (!req?.map?.[key]) throw new Error(`คำขอที่จับมาขาด map.${key}`);
    }
    if (!req?.search?.url) throw new Error('คำขอที่จับมาขาด search.url');
    return req;
  }

  async function config() {
    if (request) return request;
    let text;
    try {
      // Imported at the moment of use, so the module stays loadable where
      // there is no file system - Cloudflare hands the request in instead.
      const { readFileSync } = await import('node:fs');
      text = readFileSync(CONFIG, 'utf8');
    } catch {
      throw new Error(
        'ไม่พบ worker/vansale-request.json — ต้องจับคำขอค้นหาจาก Vansale ก่อน ' +
        '(ดู worker/README.md) ระบบไม่เดาชื่อช่องให้',
      );
    }
    request = check(JSON.parse(text));
    return request;
  }

  /** The report body, with the branch and dates of this pull put in. */
  function searchBody(req, { branch, from, to }) {
    const { map, search } = req;
    const body = new URLSearchParams();
    let sawBranch = false;
    for (const [name, value] of search.fields) {
      if (name === map.branch) {
        // Repeated branch fields from the capture collapse to the one we want,
        // rather than pulling the captured branch alongside it.
        if (sawBranch) continue;
        sawBranch = true;
        body.append(name, branch);
      } else if (name === map.from) body.append(name, from);
      else if (name === map.to) body.append(name, to);
      else body.append(name, value);
    }
    return body;
  }

  return {
    name: 'vansale',

    async open() {
      if (!cfg.vansale.user || !cfg.vansale.pass) {
        throw new Error('VANSALE_USER / VANSALE_PASS ไม่ได้ตั้งค่า');
      }
      await config();                 // fail now, not after signing in
      session = new Session();

      const base = cfg.vansale.url.replace(/\/+$/, '') + '/';
      const page = await session.fetch(base);
      const html = await page.text();

      // The password box names itself; nothing here is guessed from a list of
      // likely field names. Hidden fields (a CSRF token among them) ride along
      // untouched - dropping one turns a good password into a silent refusal.
      const form = readLoginForm(html, base);
      if (!form) throw new Error('หาแบบฟอร์มเข้าสู่ระบบในหน้า Vansale ไม่เจอ — หน้าเว็บอาจเปลี่ยน');

      const body = new URLSearchParams({ ...form.hidden });
      body.set(form.userField, cfg.vansale.user);
      body.set(form.passField, cfg.vansale.pass);

      const res = await session.fetch(form.action, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body,
      });
      const after = await res.text();

      // A rejected login comes back as the same form, with 200. Checking the
      // status alone would call that a success and every later step would then
      // fail somewhere less obvious.
      if (readLoginForm(after, base)) {
        throw new Error('เข้าสู่ระบบ Vansale ไม่สำเร็จ — ตรวจ VANSALE_USER / VANSALE_PASS');
      }
    },

    async close() { session = null; },

    /**
     * One pull: search, then download what the search left in the session.
     * The order is not optional - the export link carries no parameters of its
     * own, so without the search first it returns somebody else's last report.
     */
    async exportInvoices({ branch, from, to } = {}) {
      if (!session) throw new Error('ยังไม่ได้เข้าสู่ระบบ');
      const { search } = await config();
      const req = request;
      const want = {
        branch: branch ?? cfg.vansale.branch,
        from: from ?? defaultFrom(cfg),
        to: to ?? today(),
      };
      if (!want.branch) throw new Error('ไม่ได้ระบุสาขา — ตั้ง VANSALE_BRANCH');

      const res = await session.fetch(search.url, {
        method: 'POST',
        headers: { ...search.headers, 'content-type': search.contentType },
        body: searchBody(req, want),
      });
      if (!res.ok) throw new Error(`ค้นหารายงานไม่สำเร็จ: HTTP ${res.status}`);

      const file = await session.fetch(fileUrl(cfg), { method: 'GET' });
      if (!file.ok) throw new Error(`ดาวน์โหลดไฟล์ไม่สำเร็จ: HTTP ${file.status}`);

      const type = file.headers.get('content-type') ?? '';
      const text = await file.text();

      // Session expiry shows up here as the login page wearing a 200.
      if (readLoginForm(text, cfg.vansale.url)) {
        throw new Error('เซสชัน Vansale หมดอายุระหว่างดึงข้อมูล');
      }
      if (text.trim().length === 0) throw new Error('ไฟล์ที่ได้จาก Vansale ว่างเปล่า');
      if (text.startsWith('PK')) {
        throw new Error('Vansale ส่งไฟล์ xlsx จริงมา ซึ่งตัวอ่านฝั่งเซิร์ฟเวอร์ยังไม่รองรับ');
      }

      return { text, contentType: type, pulled: want };
    },

    async exportCredit() {
      notCaptured('ส่งออกวงเงินเครดิตคงเหลือ');
    },

    // ---- writing back into Vansale: not done, and not guessed ----
    async prepareReceipt() { notCaptured('ฟอร์มคีย์ใบรับชำระ'); },
    async saveReceipt() { notCaptured('บันทึกใบรับชำระ'); },
    async verifyReceipt() { notCaptured('อ่านใบรับชำระกลับมายืนยัน'); },
  };
}

function fileUrl(cfg) {
  const base = cfg.vansale.url.replace(/\/+$/, '');
  return `${base}/rp_status_creditandcredittax/drawReportTablefile`;
}

const today = () => new Date().toISOString().slice(0, 10);

/** Overlapping window: a bill edited after it was pulled still comes back. */
function defaultFrom(cfg) {
  const days = Number(cfg.vansale.lookbackDays || 45);
  const d = new Date(Date.now() - days * 86400_000);
  return d.toISOString().slice(0, 10);
}
