import { NextResponse } from 'next/server';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { q, exec, q1 } from '@/lib/db';
import { hashPassword, passwordProblem, hasAnyUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * One-time setup: creates the schema and the first superadmin.
 *
 * Exists because hosted SQL consoles often refuse a multi-statement script
 * ("cannot insert multiple commands into a prepared statement"), which leaves
 * an operator with no way to create the schema without installing psql.
 *
 * Guarded two ways: FLEET_API_KEY must match, and the account it creates is
 * only ever the FIRST one. Once any user exists this route can no longer mint
 * an administrator, so leaving it deployed does not leave a back door open.
 * The key travels in a header, so it never lands in a URL or an access log.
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
  let username = '';
  let password = '';
  try {
    const body = (await req.json()) as { seed?: boolean; username?: string; password?: string };
    seed = Boolean(body?.seed);
    username = String(body?.username ?? '').trim().toLowerCase();
    password = String(body?.password ?? '');
  } catch {
    /* no body is fine */
  }

  const steps: { file: string; ok: boolean; error?: string }[] = [];
  const files = ['001_schema.sql', '003_auth.sql', '004_invoices.sql', '005_payments.sql', '007_allocations.sql', '008_fix_available.sql', '009_forecourt.sql', '011_portal.sql', '013_payment_intents.sql', '014_worker.sql', '015_express.sql', '016_migrations.sql',
                 '010_seed_pumps.sql',
                 ...(seed ? ['002_seed.sql', '006_seed_banks.sql', '012_seed_esan.sql'] : [])];

  for (const file of files) {
    try {
      const sql = await readFile(path.join(process.cwd(), 'db', file), 'utf8');
      await exec(sql);
      // Recorded only after the file actually ran, so a half-applied
      // migration can never be mistaken for a finished one.
      await q(
        `insert into schema_migrations (file, applied_by) values ($1, 'setup')
         on conflict (file) do update set applied_at = now()`,
        [file]
      ).catch(() => {/* the table itself may not exist yet on a first install */});
      steps.push({ file, ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // Re-running setup is harmless and common; say so rather than alarming.
      const already = /already exists/i.test(message);
      if (already) {
        await q(
          `insert into schema_migrations (file, applied_by) values ($1, 'setup')
           on conflict (file) do nothing`, [file]
        ).catch(() => {});
      }
      steps.push({ file, ok: already, error: already ? 'มีอยู่แล้ว ข้ามไป' : message });
      if (!already) break;
    }
  }
  if (!steps.every((s) => s.ok)) {
    return NextResponse.json({ ok: false, steps }, { status: 500 });
  }

  let account: string | null = null;
  if (username || password) {
    if (await hasAnyUser()) {
      return NextResponse.json(
        {
          ok: false,
          steps,
          error:
            'มีผู้ใช้ในระบบแล้ว หน้านี้สร้างได้เฉพาะผู้ใช้คนแรกเท่านั้น ' +
            'ถ้าต้องการเพิ่มผู้ใช้ ให้เข้าสู่ระบบแล้วไปหน้าผู้ใช้งาน',
        },
        { status: 409 }
      );
    }
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      return NextResponse.json(
        { ok: false, steps, error: 'ชื่อผู้ใช้ใช้ได้เฉพาะ a-z 0-9 . _ - ยาว 3-32 ตัว' },
        { status: 400 }
      );
    }
    const bad = passwordProblem(password);
    if (bad) return NextResponse.json({ ok: false, steps, error: bad }, { status: 400 });

    await q1(
      `insert into app_users (username, password_hash, display_name, role)
       values ($1, $2, $3, 'SUPERADMIN')`,
      [username, await hashPassword(password), 'ผู้ดูแลระบบ']
    );
    account = username;
  }

  const counts = await q1<{ companies: string; vehicles: string; users: string }>(
    `select (select count(*) from fleet_companies) as companies,
            (select count(*) from vehicles)        as vehicles,
            (select count(*) from app_users)       as users`
  ).catch(() => null);

  return NextResponse.json({ ok: true, steps, counts, account });
}
