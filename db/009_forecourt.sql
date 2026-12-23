-- The forecourt: pump points and what happened at them.  Run after 001 and 004.
begin;

create type session_status as enum ('READING','FILLING','DONE','ABANDONED');

-- One row per nozzle. Sida is 2 cabinets x 2 nozzles = 4 points.
create table pump_points (
  id        bigserial primary key,
  code      text    not null unique,     -- A1, A2, B1, B2
  label     text    not null,
  island    text,
  active    boolean not null default true,
  created_at timestamptz not null default now()
);

-- A vehicle arriving at a nozzle, and what the staff did about it.
--
-- credit_status_at_read and available_at_read are copied in, not looked up
-- later: when someone asks in a month why a truck was served while over its
-- limit, the answer has to be what the screen actually showed at the time.
create table pump_sessions (
  id                 bigserial primary key,
  pump_point_id      bigint    not null references pump_points(id) on delete restrict,
  vehicle_id         bigint    references vehicles(id) on delete set null,
  company_id         bigint    references fleet_companies(id) on delete set null,
  tag_code           text,
  plate              text,
  status             session_status not null default 'READING',
  credit_status_at_read text,
  available_at_read  numeric(14,2),
  captured_at_read   timestamptz,
  litres             numeric(12,2),
  amount             numeric(14,2),
  override           boolean   not null default false,
  override_reason    text,
  staff              text,
  note               text,
  started_at         timestamptz not null default now(),
  finished_at        timestamptz,
  vansale_document_no text
);
create index pump_sessions_point_idx  on pump_sessions (pump_point_id, started_at desc);
create index pump_sessions_live_idx   on pump_sessions (pump_point_id)
  where status in ('READING','FILLING');
create index pump_sessions_company_idx on pump_sessions (company_id, started_at desc);

create view pump_session_view as
select
  s.*,
  p.code  as pump_code,
  p.label as pump_label,
  c.name  as company_name,
  c.vansale_customer_code
from pump_sessions s
join pump_points p on p.id = s.pump_point_id
left join fleet_companies c on c.id = s.company_id;

commit;
