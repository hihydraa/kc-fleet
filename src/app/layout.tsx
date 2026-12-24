import type { Metadata } from 'next';
import { Noto_Sans_Thai } from 'next/font/google';
import './globals.css';

const thai = Noto_Sans_Thai({ subsets: ['thai','latin'], display: 'swap', variable: '--thai' });

export const metadata: Metadata = {
  title: 'KC Fleet — สาขาสีดา',
  description: 'ทะเบียนบริษัท รถ แท็ก RFID และวงเงินเครดิตจาก POS Vansale',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" className={thai.variable}>
      <body>{children}</body>
    </html>
  );
}
