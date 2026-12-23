'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { attemptLogin, destroySession } from '@/lib/auth';

export async function login(_prev: string | null, fd: FormData): Promise<string | null> {
  const username = String(fd.get('username') ?? '');
  const password = String(fd.get('password') ?? '');
  if (!username || !password) return 'กรุณากรอกชื่อผู้ใช้และรหัสผ่าน';

  const ua = (await headers()).get('user-agent') ?? undefined;
  const res = await attemptLogin(username, password, ua);
  if (!res.ok) return res.error;
  redirect('/');
}

export async function logout() {
  await destroySession();
  redirect('/login');
}
