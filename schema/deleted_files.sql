create table deleted_files (
  storage_key  text primary key check (storage_key <> ''),
  bytes        bigint not null check (bytes > 0),
  delete_after timestamptz not null default now() + interval '1 hour'
);

create index deleted_files_due_idx on deleted_files (delete_after);
