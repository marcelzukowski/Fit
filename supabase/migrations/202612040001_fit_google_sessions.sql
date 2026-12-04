create table public.fit_google_sessions (
  session_hash text primary key check (session_hash ~ '^[a-f0-9]{64}$'),
  owner_email text not null,
  origin text not null,
  writable boolean not null,
  refresh_ciphertext text not null,
  version integer not null default 0,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.fit_google_sessions enable row level security;
revoke all on public.fit_google_sessions from public, anon, authenticated;
grant select, insert, update, delete on public.fit_google_sessions to service_role;
