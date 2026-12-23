-- Authentication and roles.  Run after 001_schema.sql.
begin;

create type user_role as enum ('SUPERADMIN', 'ADMIN', 'VIEWER');

create table app_users (
  id            bigserial primary key,
  username      text        not null unique,
  password_hash text        not null,
  display_name  text,
  role          user_role   not null default 'VIEWER',
  active        boolean     not null default true,
  created_at    timestamptz not null default now(),
  last_login_at timestamptz
);

-- Opaque random tokens kept server-side, so a session can be revoked and no
-- signing secret has to be managed or rotated.
create table sessions (
  token      text        primary key,
  user_id    bigint      not null references app_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  user_agent text
);
create index sessions_user_idx    on sessions (user_id);
create index sessions_expires_idx on sessions (expires_at);

-- Failed sign-in attempts, so repeated guessing against one account can be
-- slowed down and seen afterwards.
create table login_attempts (
  id       bigserial primary key,
  username text        not null,
  ok       boolean     not null,
  at       timestamptz not null default now()
);
create index login_attempts_idx on login_attempts (username, at desc);

commit;
