'use client';

/**
 * The last line of defence for a staff page that threw.
 *
 * Next strips the error message in production, so this cannot say exactly
 * what broke. What it can do is name the cause that has actually bitten this
 * project every time - the database being behind a deploy - and give the one
 * link that fixes it, instead of showing "Application error" and a number.
 */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="errwrap">
      <h1>หน้านี้เปิดไม่ได้</h1>
      <p>
        สาเหตุที่พบบ่อยที่สุดคือ <b>ฐานข้อมูลยังไม่ได้อัปเดตหลัง deploy</b> —
        การ push โค้ดไม่ได้สร้างตารางใหม่ให้เอง
      </p>
      <p>
        ให้แจ้งผู้ดูแลระบบเปิด <span className="mono">/setup</span> แล้วกดรันอัปเดตฐานข้อมูล
        จากนั้นกลับมาหน้านี้ใหม่ · ข้อมูลเดิมไม่ได้รับผลกระทบ
      </p>
      <div className="errbtns">
        <button onClick={reset}>ลองใหม่</button>
        <a href="/portal">กลับหน้าแรก</a>
      </div>
      {error.digest && <p className="small">รหัสอ้างอิงสำหรับแจ้งผู้ดูแล: {error.digest}</p>}
    </div>
  );
}
