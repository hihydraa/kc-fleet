import { schemaStatus } from '@/lib/schema-status';

/**
 * Says, on every staff page, that the database is behind the code.
 *
 * The point is that an admin sees this before a customer hits a broken page,
 * rather than finding out from a screenshot of "Application error".
 */
export default async function SchemaBanner() {
  const s = await schemaStatus();
  if (s.ok) return null;

  return (
    <div className="schemawarn">
      <b>ฐานข้อมูลยังไม่ตรงกับโค้ดที่ deploy ไว้</b>
      <div>
        {s.unknown
          ? 'ยังตรวจไม่ได้ว่าอัปเดตครบหรือยัง — น่าจะยังไม่เคยรันหลังอัปเดตครั้งล่าสุด'
          : 'ยังไม่ได้รัน ' + s.pending.length + ' รายการ: ' + s.pending.join(', ')}
        {' · '}
        <a href="/setup">เปิดหน้า /setup แล้วกดรันอัปเดต</a>
      </div>
      <div className="small">
        บางหน้าจะเปิดไม่ได้จนกว่าจะรัน ข้อมูลเดิมไม่ได้รับผลกระทบ
      </div>
    </div>
  );
}
