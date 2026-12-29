'use client';

import { useActionState } from 'react';
import { confirmExpress, type ExpressState } from './actions';

export default function ConfirmForm({ draftId }: { draftId: string }) {
  const [state, action, pending] = useActionState<ExpressState, FormData>(confirmExpress, null);

  if (state?.ok) return <div className="okbox" style={{ margin: 0 }}>{state.message}</div>;

  return (
    <form action={action} className="exform">
      <input type="hidden" name="draft_id" value={draftId} />
      <label>
        เลขที่เอกสารใน Express
        <input name="express_ref" placeholder="เช่น RC6912-0042" required />
      </label>
      <label>
        หมายเหตุ (ถ้ามี)
        <input name="note" placeholder="ไม่บังคับ" />
      </label>
      <button type="submit" disabled={pending}>
        {pending ? 'กำลังบันทึก…' : 'ตัดใน Express แล้ว'}
      </button>
      {state && !state.ok && <span className="bad">{state.message}</span>}
    </form>
  );
}
