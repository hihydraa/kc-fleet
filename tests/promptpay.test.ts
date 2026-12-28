import { crc16, promptPayPayload, parsePayload, payloadIsIntact, payeeTlv } from '../src/lib/promptpay';

let pass = 0, fail = 0;
const is = (name: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; }
  else { fail++; console.log(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`); }
};
const throws = (name: string, fn: () => unknown) => {
  try { fn(); fail++; console.log('FAIL ' + name + ' — ไม่ throw'); } catch { pass++; }
};

// The published check value for CRC-16/CCITT-FALSE. If this is wrong every
// QR this file makes is wrong, so it is the first thing tested.
is('crc16 check value', crc16('123456789').toString(16).toUpperCase(), '29B1');
is('crc16 empty', crc16('').toString(16).toUpperCase(), 'FFFF');

const p = promptPayPayload({ kind: 'mobile', value: '0812345678' }, 100);
const t = parsePayload(p);
is('format indicator', t['00'], '01');
is('one-time, not reusable', t['01'], '12');
is('currency THB', t['53'], '764');
is('amount has 2 decimals', t['54'], '100.00');
is('country', t['58'], 'TH');
is('merchant block', t['29'], '0016A00000067701011101130066812345678');
is('crc is intact', payloadIsIntact(p), true);
is('tampering is caught', payloadIsIntact(p.replace('100.00', '900.00')), false);

is('odd satang survive', parsePayload(promptPayPayload({ kind: 'natid', value: '0105558123456' }, 103250.5))['54'], '103250.50');
is('tax id target', parsePayload(promptPayPayload({ kind: 'natid', value: '0105558123456' }, 1))['29'],
   '0016A00000067701011102130105558123456');
is('one satang', parsePayload(promptPayPayload({ kind: 'mobile', value: '0812345678' }, 0.01))['54'], '0.01');

// Lengths must be computed, never assumed: a 9-digit phone must be refused
// rather than silently producing a payload that scans into someone else.
throws('short phone', () => payeeTlv({ kind: 'mobile', value: '081234567' }));
throws('long nat id', () => payeeTlv({ kind: 'natid', value: '01055581234567' }));
throws('zero amount', () => promptPayPayload({ kind: 'mobile', value: '0812345678' }, 0));
throws('negative amount', () => promptPayPayload({ kind: 'mobile', value: '0812345678' }, -5));
throws('NaN amount', () => promptPayPayload({ kind: 'mobile', value: '0812345678' }, NaN));

// Every length field must match its value, or a banking app rejects the code.
let i = 0, lengthsOk = true;
while (i + 4 <= p.length) { const l = Number(p.slice(i+2, i+4)); if (!Number.isInteger(l)) { lengthsOk = false; break; } i += 4 + l; }
is('every tag length lines up exactly', lengthsOk && i === p.length, true);

console.log(`\npromptpay: ${pass} ผ่าน, ${fail} ไม่ผ่าน`);
process.exit(fail ? 1 : 0);
