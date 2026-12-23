'use server';

import { revalidatePath } from 'next/cache';
import { q, q1 } from '@/lib/db';
import { audit } from '@/lib/audit';
import { requireUser, requireEditor } from '@/lib/auth';
import { recordRead, findByTag } from '@/lib/forecourt';

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
const num = (fd: FormData, k: string) => {
  const v = Number(String(fd.get(k) ?? '').replace(/,/g, ''));
  return Number.isFinite(v) && v > 0 ? v : null;
};

/** Stand-in for a reader, for testing and for a nozzle whose reader is down. */
export async function simulateTap(_prev: string | null, fd: FormData): Promise<string | null> {
  await requireEditor();
  const pump = str(fd, 'pump');
  const tag = str(fd, 'tag');
  if (!pump || !tag) return 'เลือกหัวจ่ายและแท็กก่อน';

  const res = await recordRead(pump, tag);
  revalidatePath('/forecourt');
  if (!res.ok) return res.error;
  if (!res.found) return 'อ่านแท็กได้ แต่ไม่รู้จักแท็กนี้ — บันทึกไว้แล้ว';
  return null;
}

export async function startFilling(fd: FormData) {
  const me = await requireEditor();
  const id = str(fd, 'id');
  const override = str(fd, 'override') === 'true';
  const reason = str(fd, 'override_reason');

  const s = await q1<{ credit_status_at_read: string | null; status: string }>(
    `select credit_status_at_read, status from pump_sessions where id = $1`,
    [id]
  );
  if (!s || s.status !== 'READING') return;

  // Soft block: the screen warns, a person decides. But a decision to serve a
  // customer who is over their limit has to carry a name and a reason, or the
  // warning is just noise.
  if (s.credit_status_at_read === 'RED' && (!override || reason.length < 3)) return;

  await q(
    `update pump_sessions
     set status = 'FILLING', staff = $2, override = $3, override_reason = nullif($4,'')
     where id = $1 and status = 'READING'`,
    [id, me.username, override, reason]
  );
  await audit({
    actor: me.username, action: override ? 'fill_override' : 'fill_start',
    entity: 'pump_session', entityId: id,
    after: { creditStatus: s.credit_status_at_read, reason: reason || null },
  });
  revalidatePath('/forecourt');
}

export async function finishFilling(fd: FormData) {
  const me = await requireEditor();
  const id = str(fd, 'id');
  await q(
    `update pump_sessions
     set status = 'DONE', finished_at = now(),
         litres = $2, amount = $3, note = nullif($4,''), staff = coalesce(staff, $5)
     where id = $1 and status in ('READING','FILLING')`,
    [id, num(fd, 'litres'), num(fd, 'amount'), str(fd, 'note'), me.username]
  );
  await audit({ actor: me.username, action: 'fill_done', entity: 'pump_session', entityId: id,
                after: { litres: num(fd, 'litres'), amount: num(fd, 'amount') } });
  revalidatePath('/forecourt');
}

export async function abandonSession(fd: FormData) {
  const me = await requireEditor();
  const id = str(fd, 'id');
  await q(
    `update pump_sessions set status = 'ABANDONED', finished_at = now(),
       note = nullif($2,''), staff = coalesce(staff, $3)
     where id = $1 and status in ('READING','FILLING')`,
    [id, str(fd, 'note'), me.username]
  );
  await audit({ actor: me.username, action: 'fill_abandon', entity: 'pump_session', entityId: id });
  revalidatePath('/forecourt');
}

/** Live state for one nozzle, polled by the screen. */
export async function pumpState(pumpCode: string) {
  await requireUser();
  const s = await q1(
    `select v.*, (select count(*) from pump_sessions x
                  where x.pump_point_id = v.pump_point_id and x.status = 'DONE'
                    and x.started_at > now() - interval '12 hours') as done_today
     from pump_session_view v
     where v.pump_code = $1 and v.status in ('READING','FILLING')
     order by v.started_at desc limit 1`,
    [pumpCode]
  );
  if (!s) return null;

  // Re-read credit now, so a screen left open does not keep showing a figure
  // that has since changed.
  const live = (s as { tag_code: string | null }).tag_code
    ? await findByTag((s as { tag_code: string }).tag_code)
    : null;
  return { session: s, live };
}
