import { cfg } from './config.js';

async function call(path, body) {
  const res = await fetch(cfg.base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-fleet-key': cfg.key },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { ok: false, error: text.slice(0, 300) }; }
  if (!res.ok) throw new Error(`${path} -> ${res.status} ${json.error ?? ''}`);
  return json;
}

export const api = {
  /** Asks for work. The reply also carries the kill switch and the mode. */
  claim: (kinds, max = 3) => call('/api/worker/claim', { worker: cfg.name, kinds, max }),
  result: (payload) => call('/api/worker/result', { worker: cfg.name, ...payload }),
  /** The whole exported file goes up as-is; the server owns the parsing. */
  invoices: (csv) => call('/api/vansale/invoices', { csv, source: 'worker:' + cfg.name }),
  credit: (csv) => call('/api/vansale/credit', { csv, source: 'worker:' + cfg.name }),
};
