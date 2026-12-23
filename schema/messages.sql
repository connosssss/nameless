create table messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations (id) on delete cascade,
  question        text not null check (btrim(question) <> ''),
  answer          text not null check (btrim(answer) <> ''),
  passages        jsonb not null,
  created_at      timestamptz not null default now()
);

create index messages_conversation_idx on messages (conversation_id, created_at);
