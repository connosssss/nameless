create table conversations (
  id         uuid primary key,
  course_id  uuid not null references courses (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index conversations_course_idx on conversations (course_id, created_at desc);
