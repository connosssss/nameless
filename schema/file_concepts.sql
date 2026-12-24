create table file_concepts (
  source_id uuid primary key references sources (id) on delete cascade,
  text_hash text not null check (text_hash ~ '^[0-9a-f]{32}$'),
  concepts  jsonb not null
);
