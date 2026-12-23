-- Sida: 2 dispenser cabinets, 2 nozzles each.
begin;
insert into pump_points (code, label, island) values
  ('A1', 'ตู้ 1 ฝั่งซ้าย',  'เกาะ A'),
  ('A2', 'ตู้ 1 ฝั่งขวา',  'เกาะ A'),
  ('B1', 'ตู้ 2 ฝั่งซ้าย',  'เกาะ B'),
  ('B2', 'ตู้ 2 ฝั่งขวา',  'เกาะ B')
on conflict (code) do nothing;
commit;
