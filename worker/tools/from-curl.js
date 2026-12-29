#!/usr/bin/env node
/**
 * Turns a "Copy as cURL" from the browser's Network tab into the request the
 * worker replays.
 *
 * Why a capture rather than hand-written field names: the search is sent in
 * the background, and the page gives no way to read what the boxes are called.
 * Guessing - date_start, from_date, datefrom - is the one failure that would
 * not announce itself: a wrong date field means the wrong period is pulled and
 * the report still looks right. Reading the real request removes the guess.
 *
 *   node tools/from-curl.js < capture.txt
 *
 * The cookie is dropped rather than saved. It is a live session key, it stops
 * working within the hour, and the worker signs in for itself anyway.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const BRANCH = /^[A-Z]\d{1,2}$/;

export function parseCurl(text) {
  // Shell line continuations first, then one pass that respects quoting.
  const flat = text.replace(/\\\r?\n/g, ' ').trim();
  const tokens = [];
  const re = /'((?:[^']|'\\'')*)'|"((?:\\.|[^"\\])*)"|(\S+)/g;
  let m;
  while ((m = re.exec(flat)) !== null) {
    if (m[1] !== undefined) tokens.push(m[1].replace(/'\\''/g, "'"));
    else if (m[2] !== undefined) tokens.push(m[2].replace(/\\(.)/g, '$1'));
    else tokens.push(m[3]);
  }
  if (tokens[0] !== 'curl') throw new Error('ไม่ใช่คำสั่ง curl — ต้องขึ้นต้นด้วย curl');

  let url = null, body = null, contentType = null;
  const headers = {};
  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === '-H' || t === '--header') {
      const h = tokens[++i] ?? '';
      const at = h.indexOf(':');
      if (at < 0) continue;
      const name = h.slice(0, at).trim().toLowerCase();
      const value = h.slice(at + 1).trim();
      if (name === 'cookie' || name === 'authorization') continue;   // never kept
      if (name === 'content-type') contentType = value;
      else if (!name.startsWith(':')) headers[name] = value;
    } else if (t === '-d' || t === '--data' || t === '--data-raw' || t === '--data-binary' || t === '--data-urlencode') {
      body = (body === null ? '' : body + '&') + (tokens[++i] ?? '');
    } else if (t === '-b' || t === '--cookie' || t === '-X' || t === '--request') {
      i++;                                                            // skipped on purpose
    } else if (!t.startsWith('-') && /^https?:\/\//i.test(t)) {
      url = t;
    }
  }
  if (!url) throw new Error('ไม่พบ URL ในคำสั่ง curl');
  if (body === null) throw new Error('ไม่พบข้อมูลที่ส่งไป (-d / --data-raw) — จับผิดบรรทัดหรือเปล่า');

  const fields = [...new URLSearchParams(body)];
  return { url, contentType: contentType ?? 'application/x-www-form-urlencoded', headers, fields };
}

/**
 * Works out which captured field is the branch and which are the two dates,
 * from the values rather than the names. Refuses instead of guessing: a config
 * that is wrong here is worse than one that is missing.
 */
export function inferMap(fields) {
  const dates = fields.filter(([, v]) => DATE.test(v));
  const branches = fields.filter(([, v]) => BRANCH.test(v));
  const problems = [];

  if (dates.length !== 2) {
    problems.push(
      dates.length < 2
        ? `พบช่องวันที่ ${dates.length} ช่อง (ต้องมี 2) — ตอนจับ ให้เลือกวันที่เริ่มกับวันที่จบคนละวันกัน`
        : `พบค่าที่หน้าตาเป็นวันที่ ${dates.length} ช่อง แยกไม่ออกว่าช่องไหนคือจากและถึง`,
    );
  } else if (dates[0][1] === dates[1][1]) {
    problems.push('วันที่เริ่มกับวันที่จบเป็นวันเดียวกัน จึงบอกไม่ได้ว่าช่องไหนเป็นช่องไหน — จับใหม่โดยใช้คนละวัน');
  }
  if (branches.length !== 1) {
    problems.push(`พบรหัสสาขา ${branches.length} ช่อง (ต้องมี 1) — ตอนจับ ให้เลือกสาขาเดียว`);
  }
  if (problems.length) return { ok: false, problems };

  const [a, b] = dates;
  const [from, to] = a[1] <= b[1] ? [a, b] : [b, a];
  return {
    ok: true,
    map: { branch: branches[0][0], from: from[0], to: to[0] },
    sample: { branch: branches[0][1], from: from[1], to: to[1] },
  };
}

export function build(text) {
  const req = parseCurl(text);
  const inferred = inferMap(req.fields);
  if (!inferred.ok) return { ok: false, problems: inferred.problems, fields: req.fields };
  return {
    ok: true,
    config: {
      capturedAt: new Date().toISOString().slice(0, 10),
      search: { url: req.url, contentType: req.contentType, headers: req.headers, fields: req.fields },
      map: inferred.map,
    },
    sample: inferred.sample,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const text = process.argv[2] ? readFileSync(process.argv[2], 'utf8') : readFileSync(0, 'utf8');
  const out = build(text);
  if (!out.ok) {
    console.error('อ่านไม่สำเร็จ:');
    for (const p of out.problems) console.error('  - ' + p);
    console.error('\nช่องที่จับได้:');
    for (const [k, v] of out.fields) console.error(`  ${k} = ${v}`);
    process.exit(1);
  }
  writeFileSync(new URL('../vansale-request.json', import.meta.url), JSON.stringify(out.config, null, 2) + '\n');
  console.log('เขียน worker/vansale-request.json แล้ว');
  console.log(`  ช่องสาขา    : ${out.config.map.branch}  (ตอนจับเลือก ${out.sample.branch})`);
  console.log(`  ช่องวันเริ่ม : ${out.config.map.from}   (${out.sample.from})`);
  console.log(`  ช่องวันจบ   : ${out.config.map.to}   (${out.sample.to})`);
  console.log(`  ช่องอื่นอีก  : ${out.config.search.fields.length - 3} ช่อง ส่งไปตามเดิมไม่แตะต้อง`);
}
