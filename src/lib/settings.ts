import 'server-only';
import { q, q1 } from './db';

export type WorkerMode = 'SHADOW' | 'LIVE';

/**
 * The kill switch and the mode live in the database on purpose.
 *
 * Put them in the worker's own environment and stopping a misbehaving bot
 * means editing a VPS and restarting it. Here, somebody who can reach the
 * admin page can stop it in one click, and the worker is told on its very
 * next request.
 */
export async function workerSettings(): Promise<{ enabled: boolean; mode: WorkerMode }> {
  const rows = await q<{ key: string; value: string }>(
    `select key, value from system_settings where key in ('worker_enabled','worker_mode')`
  );
  const get = (k: string) => rows.find((r) => r.key === k)?.value;
  return {
    // Anything other than a clear 'on' counts as off. A missing or unreadable
    // setting must never be read as permission to write to Vansale.
    enabled: get('worker_enabled') === 'on',
    mode: get('worker_mode') === 'LIVE' ? 'LIVE' : 'SHADOW',
  };
}

export async function setSetting(key: string, value: string, by: string) {
  await q(
    `insert into system_settings (key, value, updated_by) values ($1,$2,$3)
     on conflict (key) do update set value = excluded.value,
       updated_by = excluded.updated_by, updated_at = now()`,
    [key, value, by]
  );
}

export async function settingRow(key: string) {
  return q1<{ value: string; updated_by: string | null; updated_at: string }>(
    `select value, updated_by, updated_at from system_settings where key = $1`, [key]
  );
}
