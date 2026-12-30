'use client';

import { useActionState } from 'react';
import { confirmImported } from './actions';

export default function ConfirmForm({ type, count }: { type: 'SI' | 'SJ'; count: number }) {
  const [msg, action, pending] = useActionState(confirmImported, null);
  const ok = msg?.startsWith('OK:');

  return (
    <form action={action} className="vsconf">
      <input type="hidden" name="type" value={type} />
      <label>
        <span>Vansale แจ้งว่านำเข้าสำเร็จกี่รายการ</span>
        <input name="count" inputMode="numeric" autoComplete="off" placeholder={String(count)} />
      </label>
      <button type="submit" disabled={pending}>
        {pending ? 'กำลังบันทึก…' : 'บันทึกว่านำเข้าแล้ว'}
      </button>
      {msg && (
        <p style={{ fontSize: 12.5, margin: 0, color: ok ? 'var(--ok)' : 'var(--bad)' }}>
          {ok ? msg.slice(3) : msg}
        </p>
      )}
    </form>
  );
}
