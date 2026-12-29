/**
 * A stand-in Vansale, copying the behaviour observed on the real site on
 * 29 Dec 2026 rather than behaviour that would be easy to code against:
 *
 *  - a rejected login answers 200 with the login form again, not 401
 *  - hidden form fields (a CSRF token) must come back or the login is refused
 *  - the export link carries no parameters; it serves whatever this session
 *    last searched for, so a client that skips the search gets stale data
 *  - an expired session answers the export with the login page, also 200
 *  - the export is an HTML table wearing a spreadsheet's content type
 *  - the table ends in a total row whose cells are merged
 *
 * Every one of those is a way for a careless client to report success while
 * bringing back nothing, or somebody else's figures.
 */
import { createServer } from 'node:http';

export const LOGIN_PAGE = `<html><body><form action="/login_check" method="post">
  <input type="hidden" name="csrf_kcp" value="TOKEN-123">
  <select name="lang"><option value="th">ภาษาไทย</option></select>
  <input type="text" name="txtUser" placeholder="ชื่อผู้ใช้">
  <input type="password" name="txtPass" placeholder="รหัสผ่าน">
  <button type="submit">เข้าสู่ระบบ</button></form></body></html>`;

const HEAD = ['#', 'ลำดับที่', 'สาขา', 'วันที่', 'เลขที่เอกสาร', 'รหัสลูกค้า', 'ชื่อ', 'ประเภท',
  'มูลค่า', 'ยอดชำระ', 'ยอดค้างชำระ', 'หมายเหตุเอกสาร', 'สถานะการชำระ',
  'เครดิตเทอม (วัน)', 'เกินกำหนด (วัน)'];

/** Bills the stand-in will serve. Dates are plain so the window can be checked. */
export const BILLS = [
  { no: 'SIA1261200001', date: '2026-12-01', code: 'ST51315', name: 'หจก. อีสานรวมใจขนส่ง', amount: 20314.10, paid: 0, term: 30, over: 2 },
  { no: 'SIA1261200002', date: '2026-12-04', code: 'ST51315', name: 'หจก. อีสานรวมใจขนส่ง', amount: 31896.00, paid: 31896.00, term: 30, over: 0 },
  { no: 'SIA1261200003', date: '2026-12-08', code: 'ST99999', name: 'ลูกค้าที่ยังไม่มีในระบบ', amount: 1500.00, paid: 0, term: 30, over: 0 },
];

const money = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function reportHtml(branch, from, to) {
  const rows = BILLS.map((b, i) => `<tr><td><span class="ic"></span></td><td>${i + 1}</td>
    <td>${branch}</td><td>${b.date} 09:0${i}:00</td><td>${b.no}</td><td>${b.code}</td>
    <td>${b.name}&nbsp;${b.code}</td><td>ยางตลาด</td><td>${money(b.amount)}</td>
    <td>${money(b.paid)}</td><td>${money(b.amount - b.paid)}</td><td>ช่วง ${from}..${to}</td>
    <td>${b.paid >= b.amount ? 'ชำระแล้ว' : 'ค้างชำระ'}</td><td>${b.term}</td><td>${b.over || '-'}</td></tr>`).join('');
  const t = BILLS.reduce((a, b) => ({ amount: a.amount + b.amount, paid: a.paid + b.paid }), { amount: 0, paid: 0 });
  return `<html><head><meta charset="utf-8"></head><body><table border="1">
    <thead><tr>${HEAD.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${rows}</tbody>
    <tfoot><tr><td colspan="8">รวมทั้งหมด</td><td>${money(t.amount)}</td><td>${money(t.paid)}</td>
      <td>${money(t.amount - t.paid)}</td><td colspan="3"></td></tr></tfoot>
  </table></body></html>`;
}

export async function startFakeVansale() {
  const sessions = new Map();
  let seq = 0;

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const sid = /sid=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
    const raw = await new Promise((r) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => r(b)); });
    const form = new URLSearchParams(raw);
    const send = (code, text, type = 'text/html; charset=utf-8') =>
      (res.writeHead(code, { 'content-type': type }), res.end(text));

    if (url.pathname === '/') {
      const id = 's' + ++seq;
      sessions.set(id, {});
      res.setHeader('set-cookie', [`sid=${id}; Path=/; HttpOnly`, 'other=1; Path=/']);
      return send(200, LOGIN_PAGE);
    }
    if (url.pathname === '/login_check') {
      if (form.get('csrf_kcp') !== 'TOKEN-123') return send(200, LOGIN_PAGE);
      if (form.get('txtUser') !== 'bot' || form.get('txtPass') !== 'right-pass') return send(200, LOGIN_PAGE);
      sessions.get(sid).in = true;
      return send(200, '<html><body><h1>หน้าหลัก</h1></body></html>');
    }
    if (url.pathname.endsWith('/drawReportTable')) {
      const s = sessions.get(sid);
      if (!s?.in) return send(200, LOGIN_PAGE);
      s.last = {
        branch: form.getAll('branch[]').join(','),
        from: form.get('date_start'), to: form.get('date_end'),
        doctypes: form.getAll('doctype[]').join(','), status: form.get('status'),
      };
      return send(200, '<div>ok</div>');
    }
    if (url.pathname.endsWith('/drawReportTablefile')) {
      const s = sessions.get(sid);
      if (!s?.in || s.expired) { if (s) s.in = false; return send(200, LOGIN_PAGE); }
      if (!s.last) return send(200, '<html><body>ไม่มีรายงาน</body></html>');
      return send(200, reportHtml(s.last.branch, s.last.from, s.last.to),
        'application/vnd.ms-excel; charset=utf-8');
    }
    return send(404, 'no');
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base, server, sessions,
    expireAll() { for (const s of sessions.values()) if (s.in) s.expired = true; },
    lastSearch() { return [...sessions.values()].map((s) => s.last).filter(Boolean).at(-1); },
    capture: () => `curl '${base}/rp_status_creditandcredittax/drawReportTable' \\
  -H 'accept: */*' \\
  -H 'content-type: application/x-www-form-urlencoded; charset=UTF-8' \\
  -H 'Cookie: sid=SECRET-DO-NOT-KEEP' \\
  -H 'x-requested-with: XMLHttpRequest' \\
  --data-raw 'branch%5B%5D=A1&doctype%5B%5D=1&doctype%5B%5D=2&status=&date_start=2026-12-01&date_end=2026-12-15&creditterm='`,
    stop() { server.close(); },
  };
}
