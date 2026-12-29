-- Fixture for the forecourt kiosk test: one vehicle waiting with plenty of
-- credit, one over its limit, one mid-fill, and one pump free.
begin;
delete from pump_sessions;

insert into pump_sessions (pump_point_id, vehicle_id, company_id, tag_code, plate, status,
       credit_status_at_read, available_at_read, captured_at_read, staff, started_at)
select p.id, v.id, v.company_id, t.epc, v.plate, 'READING', 'GREEN', 48200.00,
       now() - interval '6 minutes', null, now() - interval '95 seconds'
from pump_points p, vehicles v join vehicle_tags t on t.vehicle_id = v.id
where p.code='A1' and v.plate='75-1501 กส' limit 1;

insert into pump_sessions (pump_point_id, vehicle_id, company_id, tag_code, plate, status,
       credit_status_at_read, available_at_read, captured_at_read, staff, started_at)
select p.id, v.id, v.company_id, t.epc, v.plate, 'READING', 'RED', -3250.00,
       now() - interval '3 minutes', null, now() - interval '20 seconds'
from pump_points p, vehicles v join vehicle_tags t on t.vehicle_id = v.id
where p.code='A2' and v.plate='75-1502 กส' limit 1;

insert into pump_sessions (pump_point_id, vehicle_id, company_id, tag_code, plate, status,
       credit_status_at_read, available_at_read, captured_at_read, staff, started_at)
select p.id, v.id, v.company_id, t.epc, v.plate, 'FILLING', 'AMBER', 9800.00,
       now() - interval '12 minutes', 'สมชาย', now() - interval '4 minutes'
from pump_points p, vehicles v join vehicle_tags t on t.vehicle_id = v.id
where p.code='B1' and v.plate='75-1503 กส' limit 1;
commit;
