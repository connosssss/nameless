create table courses (
  id         uuid primary key default gen_random_uuid(),
  owner_id   text not null check (owner_id <> ''),    -- user ID from the Neon Auth token
  name       text not null check (btrim(name) <> ''),
  code       text,
  term       text,
  created_at timestamptz not null default now()
);

create index courses_owner_idx on courses (owner_id, created_at desc);
