create extension if not exists vector;

create table chunks (
  source_id uuid not null references sources (id) on delete cascade,
  page      int not null check (page > 0),
  ord       int not null check (ord >= 0),
  heading   text,
  content   text not null check (btrim(content) <> ''),
  read_by   text not null check (read_by in ('file', 'tesseract', 'rough', 'llm')),
  search    tsvector not null generated always as (
              setweight(to_tsvector('english', coalesce(heading, '')), 'A')
              || to_tsvector('english', content)
            ) stored,
  embedding vector(768),

  primary key (source_id, page, ord)
);

create index chunks_search_idx on chunks using gin (search);
