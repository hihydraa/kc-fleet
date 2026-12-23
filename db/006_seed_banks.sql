-- DUMMY receiving accounts, so the slip checks can be exercised before the
-- real KCP account numbers are agreed.  Every row is flagged is_dummy, and the
-- screen refuses to call the whitelist ready while any dummy row is active.
begin;

insert into bank_accounts (bank_name, account_name, masked_account, last4, is_dummy, note)
values
  ('กสิกรไทย',    'บจก. เคซี ปิโตรเลียม (ตัวอย่าง)', 'xxx-x-x1234-x', '1234', true, 'ข้อมูลสมมติ รอเลขบัญชีจริง'),
  ('ไทยพาณิชย์',  'บจก. เคซี ปิโตรเลียม (ตัวอย่าง)', 'xxx-xxx5678-x', '5678', true, 'ข้อมูลสมมติ รอเลขบัญชีจริง'),
  ('กรุงไทย',     'บจก. เคซี ปิโตรเลียม (ตัวอย่าง)', 'xxx-x-x9012-x', '9012', true, 'ข้อมูลสมมติ รอเลขบัญชีจริง')
on conflict do nothing;

commit;
