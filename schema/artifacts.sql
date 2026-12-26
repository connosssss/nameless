create table artifacts (
  id         uuid primary key default gen_random_uuid(),
  course_id  uuid not null references courses (id) on delete cascade,
  kind       text not null check (kind in ('map', 'note')),
  title      text not null check (btrim(title) <> ''),
  content    jsonb not null,
  created_at timestamptz not null default now()
);

create index artifacts_course_idx on artifacts (course_id, created_at desc);
