import type { MonthFuel } from '@/lib/portal-data';

const baht = (n: number) =>
  n.toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 0 });

const TH_MONTH: Record<string, string> = {
  Jan: 'ม.ค.', Feb: 'ก.พ.', Mar: 'มี.ค.', Apr: 'เม.ย.', May: 'พ.ค.', Jun: 'มิ.ย.',
  Jul: 'ก.ค.', Aug: 'ส.ค.', Sep: 'ก.ย.', Oct: 'ต.ค.', Nov: 'พ.ย.', Dec: 'ธ.ค.',
};

/**
 * Monthly fuel spend.
 *
 * One series, so no legend and no palette: the heading says what is plotted.
 * Only the newest column is labelled — a number over every column is noise and
 * goes unread. The rest are in the table underneath, which is also what a
 * screen reader and a printout get.
 */
export default function SpendChart({ data }: { data: MonthFuel[] }) {
  const W = 680, H = 190, PAD_L = 8, PAD_R = 8, PAD_T = 24, AXIS = 26;
  const plotH = H - PAD_T - AXIS;
  const peak = Math.max(1, ...data.map((d) => d.amount));
  const band = (W - PAD_L - PAD_R) / Math.max(1, data.length);
  const barW = Math.min(24, band - 14);           // capped; the leftover is air
  const y = (v: number) => PAD_T + plotH - (v / peak) * plotH;
  const ticks = [0, 0.5, 1].map((t) => ({ v: peak * t, y: PAD_T + plotH - t * plotH }));
  const last = data.length - 1;
  const total = data.reduce((s, d) => s + d.amount, 0);

  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img"
           aria-label={`ค่าน้ำมันรายเดือน ${data.length} เดือนย้อนหลัง รวม ${baht(total)} บาท`}>
        {ticks.map((t, k) => (
          <g key={k}>
            <line x1={PAD_L} x2={W - PAD_R} y1={t.y} y2={t.y} className="grid" />
            {k > 0 && <text x={PAD_L} y={t.y - 5} className="tick">{baht(t.v)}</text>}
          </g>
        ))}

        {data.map((d, k) => {
          const cx = PAD_L + band * k + band / 2;
          const x = cx - barW / 2;
          const top = d.amount > 0 ? y(d.amount) : PAD_T + plotH;
          const h = PAD_T + plotH - top;
          const r = Math.min(4, h);               // never round more than the bar is tall
          return (
            <g key={d.ym} className="col">
              {/* Hit area spans the whole band, so hovering never needs precision. */}
              <rect x={PAD_L + band * k} y={PAD_T} width={band} height={plotH} className="hit" />
              {h > 0 && (
                <path className="bar" d={
                  `M${x} ${PAD_T + plotH} L${x} ${top + r} Q${x} ${top} ${x + r} ${top}` +
                  ` L${x + barW - r} ${top} Q${x + barW} ${top} ${x + barW} ${top + r}` +
                  ` L${x + barW} ${PAD_T + plotH} Z`} />
              )}
              <text x={cx} y={H - 8} className="xlab">{TH_MONTH[d.label] ?? d.label}</text>
              {k === last && d.amount > 0 && (
                <text x={cx} y={top - 7} className="tip">{baht(d.amount)}</text>
              )}
              <text x={cx} y={top - 7} className="hov">
                {d.amount > 0 ? baht(d.amount) + ' บาท' : 'ไม่มีการเติม'}
              </text>
            </g>
          );
        })}
      </svg>

      <details className="tableview">
        <summary>ดูเป็นตาราง</summary>
        <table>
          <thead><tr><th>เดือน</th><th className="num">ลิตร</th><th className="num">บาท</th><th className="num">ครั้ง</th></tr></thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.ym}>
                <td>{TH_MONTH[d.label] ?? d.label}</td>
                <td className="num">{d.litres ? baht(d.litres) : '—'}</td>
                <td className="num">{d.amount ? baht(d.amount) : '—'}</td>
                <td className="num">{d.fills || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
