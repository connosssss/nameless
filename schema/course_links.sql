create table course_links (
  course_id uuid primary key references courses (id) on delete cascade,
  made_from jsonb not null,
  same      jsonb not null,
  links     jsonb not null
);
