'use client';

import { useState } from 'react';

/**
 * A number pad for the forecourt.
 *
 * The attendant is standing at a tablet, outdoors, often with one hand still
 * on something. An on-screen keyboard here means small keys, a layout that
 * covers half the screen, and a cursor to place. Ten big buttons do not.
 */
export default function Keypad({
  label, name, value, onChange, onClose,
}: {
  label: string;
  name: string;
  value: string;
  onChange: (v: string) => void;
  onClose: () => void;
}) {
  const push = (k: string) => {
    if (k === '.' && value.includes('.')) return;
    // Two decimal places is as fine as a pump reads; more is a mis-tap.
    if (value.includes('.') && value.split('.')[1].length >= 2 && k !== '.') return;
    if (value.replace('.', '').length >= 9) return;
    onChange((value === '0' && k !== '.' ? '' : value) + k);
  };

  return (
    <div className="kpad-wrap" role="group" aria-label={label}>
      <div className="kpad">
        <div className="kpad-head">
          <span>{label}</span>
          <button type="button" className="kpad-x" onClick={onClose} aria-label="ปิดแป้นตัวเลข">
            ✕
          </button>
        </div>
        <output className="kpad-out" aria-live="polite">{value || '0'}</output>
        <input type="hidden" name={name} value={value} readOnly />
        <div className="kpad-keys">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0'].map((k) => (
            <button type="button" key={k} onClick={() => push(k)}>{k}</button>
          ))}
          <button type="button" onClick={() => onChange(value.slice(0, -1))} aria-label="ลบตัวสุดท้าย">
            ⌫
          </button>
        </div>
        <button type="button" className="kpad-done" onClick={onClose}>เสร็จ</button>
      </div>
    </div>
  );
}
