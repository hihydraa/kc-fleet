/**
 * A stand-in for Vansale, for testing the loop without touching the real
 * system. It behaves like the real adapter is required to behave, including
 * the read-back check, so the protocol can be proved end to end here.
 */
const keyed = new Map();

export function makeMock(opts = {}) {
  return {
    name: 'mock',
    async open() {},
    async close() {},
    // Same shape as the real adapter, so the loop cannot be written against a
    // convenience the real one does not offer.
    async exportInvoices() {
      return {
        text: 'เลขที่เอกสาร,วันที่เอกสาร,รหัสลูกค้า,ชื่อลูกค้า,มูลค่า,ยอดชำระ,ยอดค้างชำระ\n' +
              'SIAMOCK-01,27/11/2569,ST51315,หจก. อีสานรวมใจขนส่ง,5000.00,0.00,5000.00\n',
        contentType: 'text/csv',
        pulled: { branch: 'MOCK', from: '2026-11-01', to: '2026-11-30' },
      };
    },
    async exportCredit() {
      return {
        text: 'รหัสลูกค้า,ชื่อลูกค้า,วงเงิน,วงเงินคงเหลือ\nST51315,หจก. อีสานรวมใจขนส่ง,100000.00,-3250.00\n',
        contentType: 'text/csv',
      };
    },
    /** Fills the receipt form and stops short of saving. */
    async prepareReceipt(job) {
      return {
        amount: Number(job.payload.amount),
        invoices: (job.payload.lines ?? []).map((l) => l.document_no),
      };
    },
    async saveReceipt(job, prepared) {
      if (opts.failSave) throw new Error('mock: save failed');
      const no = 'RIAMOCK-' + String(keyed.size + 1).padStart(4, '0');
      if (!opts.saveSilentlyFails) keyed.set(no, prepared.amount);
      return no;
    },
    /** Reads the receipt back out. Returning false must stop the credit moving. */
    async verifyReceipt(receiptNo, amount) {
      if (opts.verifyFails) return false;
      return keyed.get(receiptNo) === amount;
    },
  };
}
