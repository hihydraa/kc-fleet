/** Shared with client components, so it must not import anything server-only. */
export type Role = 'SUPERADMIN' | 'ADMIN' | 'VIEWER';

export const ROLE_LABEL: Record<Role, string> = {
  SUPERADMIN: 'ผู้ดูแลสูงสุด',
  ADMIN: 'แก้ไขข้อมูลได้',
  VIEWER: 'ดูอย่างเดียว',
};
