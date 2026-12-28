'use client';

import { useEffect, useState } from 'react';

/**
 * Counts down in the browser so the customer can see the request going stale
 * while they are in their banking app. The server decides what is actually
 * expired; this is only the warning.
 */
export default function Countdown({ seconds }: { seconds: number }) {
  const [left, setLeft] = useState(seconds);

  useEffect(() => {
    setLeft(seconds);
    const t = setInterval(() => setLeft((n) => (n > 0 ? n - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [seconds]);

  if (left <= 0) {
    return (
      <div className="qrtime out">
        หมดอายุแล้ว — <a href="/portal/invoices">เลือกบิลใหม่</a>
      </div>
    );
  }
  const m = Math.floor(left / 60);
  const s = left % 60;
  return (
    <div className={'qrtime' + (left < 300 ? ' soon' : '')}>
      ใช้ได้อีก {m}:{String(s).padStart(2, '0')} นาที
    </div>
  );
}
