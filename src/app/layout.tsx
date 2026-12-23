import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'KC Fleet — ฐานข้อมูลหลัก',
  description: 'ทะเบียนบริษัท รถ แท็ก RFID และวงเงินเครดิตจาก POS Vansale',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  );
}
