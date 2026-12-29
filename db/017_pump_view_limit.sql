-- The forecourt screen draws the credit as a bar, not a number, so it needs
-- the limit as well as what is left. A number says 48,200; a bar says "about
-- half", which is what someone glancing up from a truck actually needs.
--
-- The limit is the company's limit now, not the limit at the moment the tag
-- was read. available_at_read is still the figure the decision was made on -
-- the limit only sets the length of the bar.
begin;

-- Dropped rather than replaced: Postgres refuses to re-create a view that
-- inserts a column in the middle, and the new columns belong beside the ones
-- they relate to rather than tacked on the end.
drop view if exists pump_session_view;

create view pump_session_view as
select
  s.*,
  p.code  as pump_code,
  p.label as pump_label,
  p.island as pump_island,
  c.name  as company_name,
  c.vansale_customer_code,
  c.credit_limit
from pump_sessions s
join pump_points p on p.id = s.pump_point_id
left join fleet_companies c on c.id = s.company_id;

insert into schema_migrations (file, applied_by) values ('017_pump_view_limit.sql', 'migration')
on conflict (file) do nothing;

commit;
