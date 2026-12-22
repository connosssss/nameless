create table sources (
  id            uuid primary key default gen_random_uuid(),
  course_id     uuid not null references courses (id) on delete restrict,
  kind          text not null default 'general'
                check (kind in ('general', 'reading', 'notes', 'exam_example')),
  title         text not null check (btrim(title) <> ''),
  storage_key   text not null unique check (storage_key <> ''),
  mime          text not null check (mime <> ''),
  bytes         bigint not null check (bytes > 0),
  sha256        text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  status        text not null default 'uploading'
                check (status in ('uploading', 'processing', 'ready', 'failed')),
  error         text check (btrim(error) <> ''),
  feeds_answers boolean not null default true,
  page_count    int check (page_count > 0),
  created_at    timestamptz not null default now(),

  unique (course_id, sha256),
  constraint sources_error_matches_status check ((status = 'failed') = (error is not null))
);
