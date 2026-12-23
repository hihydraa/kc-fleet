import { NextResponse } from 'next/server';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { exec, q1 } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * One-time setup: creates the schema, optionally loads sample data.
 *
 * Exists because hosted SQL consoles often refuse a multi-statement script
 * ("cannot insert multiple commands into a prepared statement"), which leaves
 * an operator with no way to create the schema without installing psql.
 *
 * Protected by FLEET_API_KEY, sent as a header so the secret never lands in a
 * URL or a server access log.
 */
export async function POST(req: Request) {
  const key = process.env.FLEET_API_KEY;
  if (!key) {
    return NextResponse.json(
      { ok: false, error: 'ยังไม่ได้ตั้ง FLEET_API_KEY บนเซิร์ฟเวอร์' },
      { status: 500 }
    );
  }
  if (req.headers.get('x-fleet-key') !== key) {
    return NextResponse.json({ ok: false, error: 'คีย์ไม่ถูกต้อง' }, { status: 401 });
  }

  let seed = false;
  try {
    const body = (await req.json()) as { seed?: boolean };
    seed = Boolean(body?.seed);
  } catch {
    /* no body is fine */
  }

  const steps: { file: string; ok: boolean; error?: string }[] = [];
  const files = ['001_schema.sql', ...(seed ? ['002_seed.sql'] : [])];

  for (const file of files) {
    try {
      const sql = await readFile(path.join(process.cwd(), 'db', file), 'utf8');
      await exec(sql);
      steps.push({ file, ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // Re-running setup is harmless and common; say so rather than alarming.
      const already = /already exists/i.test(message);
      steps.push({ file, ok: already, error: already ? 'มีอยู่แล้ว ข้ามไป' : message });
      if (!already) break;
    }
  }

  const counts = await q1<{ companies: string; vehicles: string }>(
    `select (select count(*) from fleet_companies) as companies,
            (select count(*) from vehicles)        as vehicles`
  ).catch(() => null);

  const ok = steps.every((s) => s.ok);
  return NextResponse.json({ ok, steps, counts }, { status: ok ? 200 : 500 });
}
