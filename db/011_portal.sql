-- Customer portal: accounts that belong to a customer company.  Run after 003_auth.sql.
begin;

create type portal_role as enum ('OWNER','ACCOUNTING','TRANSPORT');

-- A portal account is ALWAYS tied to exactly one company, and company_id is
-- not nullable. Every portal query filters by it. An account that could exist
-- without a company would be an account that could see everything.
create table portal_users (
  id            bigserial primary key,
  company_id    bigint      not null references fleet_companies(id) on delete cascade,
  username      text        not null unique,
  password_hash text        not null,
  display_name  text,
  role          portal_role not null default 'OWNER',
  active        boolean     not null default true,
  created_at    timestamptz not null default now(),
  created_by    text,
  last_login_at timestamptz
);
create index portal_users_company_idx on portal_users (company_id);

-- Separate session table and separate cookie from staff. A customer session
-- must never be usable as a staff session, and the clean way to guarantee that
-- is for the two to share nothing.
create table portal_sessions (
  token      text        primary key,
  user_id    bigint      not null references portal_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  user_agent text
);
create index portal_sessions_user_idx on portal_sessions (user_id);

-- Tell staff and customer sign-in attempts apart in the throttle.
alter table login_attempts add column if not exists scope text not null default 'staff';

commit;
