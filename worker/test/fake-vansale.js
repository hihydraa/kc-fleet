/**
 * A stand-in Vansale, built from the real page's own source rather than from
 * what would be convenient to code against:
 *
 *  - a rejected login answers 200 with the login form again, not 401
 *  - hidden form fields (a CSRF token) must come back or the login is refused
 *  - an expired session answers an ajax call with the login page, also 200
 *  - the branch list is fetched, and its values are numeric ids, not codes
 *  - the report is fetched ONE DAY AT A TIME and answers with JSON
 *
 * Each of those is a way for a careless client to report success while
 * bringing back nothing, or somebody else's figures.
 */
import { createServer } from 'node:http';

export const LOGIN_PAGE = `<html><body><form action="/login_check" method="post">
  <input type="hidden" name="csrf_kcp" value="TOKEN-123">
  <select name="lang"><option value="th">ภาษาไทย</option></select>
  <input type="text" name="txtUser" placeholder="ชื่อผู้ใช้">
  <input type="password" name="txtPass" placeholder="รหัสผ่าน">
  <button type="submit">เข้าสู่ระบบ</button></form></body></html>`;

export const BRANCHES = [
  { id: 109, co: 'D1', na: 'คลังกระจายสินค้า ยางตลาด' },
  { id: 112, co: 'A1', na: 'V1 สาย มิเตอร์ 65' },
  { id: 114, co: 'A3', na: 'V3 สาย 66' },
];

/** Bills, keyed by the day the report is asked for. */
export const BILLS = [
  { day: '2026-12-01', receipt: 'SIA1261200001', member_code: 'ST51315',
    member_name: 'หจก. อีสานรวมใจขนส่ง', total: '20314.10', amount: '0.00',
    balance: '20314.10', status: 'ค้างชำระ', credit_term: '30', day_over: '2' },
  { day: '2026-12-04', receipt: 'SIA1261200002', member_code: 'ST51315',
    member_name: 'หจก. อีสานรวมใจขนส่ง', total: '31896.00', amount: '31896.00',
    balance: '0.00', status: 'ชำระแล้ว', credit_term: '30', day_over: '-' },
  // จ่ายมาบางส่วน — บิลแบบนี้เท่านั้นที่บอกได้ว่าคอลัมน์เงินสลับกันหรือไม่
  { day: '2026-12-08', receipt: 'SIA1261200003', member_code: 'ST99999',
    member_name: 'ลูกค้าที่ยังไม่มีในระบบ', total: '1500.00', amount: '500.00',
    balance: '1000.00', status: 'ค้างชำระ', credit_term: '30', day_over: '1' },
];

export async function startFakeVansale(opts = {}) {
  const sessions = new Map();
  const asked = [];                       // every day actually requested
  let seq = 0;

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const sid = /sid=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
    const raw = await new Promise((r) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => r(b)); });
    const form = new URLSearchParams(raw);
    const send = (code, text, type = 'text/html; charset=utf-8') =>
      (res.writeHead(code, { 'content-type': type }), res.end(text));
    const json = (v) => send(200, JSON.stringify(v), 'application/json; charset=utf-8');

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

    const s = sessions.get(sid);
    const live = s?.in && !s?.expired;
    if (url.pathname.endsWith('/findBranch')) {
      if (!live) { if (s) s.in = false; return send(200, LOGIN_PAGE); }
      if (form.get('rtc_id') !== '16') return json([]);
      return json(BRANCHES);
    }
    if (url.pathname.endsWith('/rp_status_creditandcredittax_order')) {
      if (!live) { if (s) s.in = false; return send(200, LOGIN_PAGE); }
      const day = form.get('date_from');
      asked.push({ day, branch: form.get('txt_branch'), type: form.get('txt_type') });
      const wantId = String(form.get('txt_branch') ?? '').replace(/,+$/, '');
      const branch = BRANCHES.find((b) => String(b.id) === wantId);
      if (!branch) return json([]);
      return json(BILLS.filter((b) => b.day === day).map((b, i) => ({
        id: 1000 + i,
        branch_code: branch.co, branch_name: branch.na,
        order_date: `${b.day} 09:0${i}:00`,
        receipt: b.receipt, member_code: b.member_code, member_name: b.member_name,
        member_type: 'ยางตลาด',
        // สลับคอลัมน์เงินตามคำสั่ง เพื่อพิสูจน์ว่าด่านตรวจจับได้
        total: opts.swapMoney ? b.amount : b.total,
        amount: opts.swapMoney ? b.total : b.amount,
        balance: b.balance,
        remark: '', status: b.status, credit_term: b.credit_term,
        add_date: b.day, date_now: '2026-12-29', day: b.day_over,
        total_credittrem: b.credit_term,
      })));
    }
    return send(404, 'no');
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    asked,
    expireAll() { for (const s of sessions.values()) if (s.in) s.expired = true; },
    stop() { server.close(); },
  };
}
