/**
 * The real Vansale adapter.
 *
 * ===================================================================
 *  INCOMPLETE ON PURPOSE. The selectors below are placeholders.
 *
 *  Nobody has written these against the real screens yet, because that
 *  needs somebody signed in to Vansale looking at the receipt form. They
 *  are marked NEEDS_SELECTOR and every one of them throws rather than
 *  guessing: a selector that silently matches the wrong field is how a
 *  receipt gets keyed against the wrong customer.
 *
 *  Everything around this file - the queue, the lease, shadow mode, the
 *  read-back check, the kill switch - is finished and tested. Filling
 *  these in is the remaining work, and it is one sitting with the screens
 *  open.
 * ===================================================================
 */

const NEEDS_SELECTOR = (what) => {
  throw new Error(
    `ยังไม่ได้ใส่ selector สำหรับ "${what}" ใน worker/src/adapters/vansale.js — ` +
    `ต้องเปิดหน้าจอ Vansale ดูก่อน ระบบจึงไม่เดาให้`
  );
};

export function makeVansale(cfg) {
  let browser, page;

  return {
    name: 'vansale',

    async open() {
      // Imported here, not at the top, so the mock adapter can run in places
      // where Playwright's browsers are not installed.
      const { chromium } = await import('playwright');
      browser = await chromium.launch({ headless: cfg.headless });
      page = await browser.newPage();
      await page.goto(cfg.vansale.url, { waitUntil: 'domcontentloaded' });

      if (!cfg.vansale.user || !cfg.vansale.pass) {
        throw new Error('VANSALE_USER / VANSALE_PASS ไม่ได้ตั้งค่า');
      }
      NEEDS_SELECTOR('ช่องชื่อผู้ใช้ รหัสผ่าน และปุ่มเข้าสู่ระบบ');
    },

    async close() {
      await browser?.close().catch(() => {});
    },

    /** ตรวจสอบ → สถานะ ขายเชื่อ → ส่งออก. Returns the exported file as text. */
    async exportInvoices() {
      NEEDS_SELECTOR('เมนูรายงานตรวจสอบ > สถานะ ขายเชื่อ และปุ่มส่งออก');
    },

    /** กำหนดวงเงินเครดิต → ส่งออกเครดิตคงเหลือ. */
    async exportCredit() {
      NEEDS_SELECTOR('หน้ากำหนดวงเงินเครดิต และปุ่มส่งออกเครดิตคงเหลือ');
    },

    /**
     * Everything up to, but NOT including, pressing save.
     *
     * The split matters: in SHADOW the worker runs exactly this and stops, so
     * what it reports is what it really filled in, not a guess about what it
     * would have filled in.
     */
    async prepareReceipt(job) {
      NEEDS_SELECTOR('ฟอร์มคีย์ใบรับชำระ: เลือกลูกค้า เลือกบิล และกรอกยอด');
    },

    async saveReceipt(job, prepared) {
      NEEDS_SELECTOR('ปุ่มบันทึกใบรับชำระ และที่อ่านเลขที่ใบรับชำระหลังบันทึก');
    },

    /**
     * Reads the receipt back out of Vansale.
     *
     * Must query Vansale again rather than trust the page left on screen after
     * saving. If this returns false the payment is treated as not keyed, and
     * the customer keeps their provisional credit - the safe direction, since
     * the alternative is taking credit away for money Vansale has no record of.
     */
    async verifyReceipt(receiptNo, amount) {
      NEEDS_SELECTOR('รายงานรับชำระหนี้ สำหรับอ่านใบรับชำระกลับมายืนยัน');
    },
  };
}
