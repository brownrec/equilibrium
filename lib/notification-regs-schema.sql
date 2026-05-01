-- Run this in Supabase SQL editor to support notification logging.

create table if not exists public.survey_session_regs (
  session_name text primary key,
  survey_opt_in boolean not null default false,
  survey_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ended_at timestamptz
);

create table if not exists public.contact_regs (
  id bigserial primary key,
  full_name text not null,
  email text not null,
  message text not null,
  source text,
  created_at timestamptz not null default now()
);

-- Enable RLS to satisfy Supabase Security Advisor checks.
alter table if exists public.survey_session_regs enable row level security;
alter table if exists public.contact_regs enable row level security;

drop policy if exists "survey_session_regs_read" on public.survey_session_regs;
create policy "survey_session_regs_read"
on public.survey_session_regs
for select
to anon, authenticated
using (true);

drop policy if exists "survey_session_regs_insert" on public.survey_session_regs;
create policy "survey_session_regs_insert"
on public.survey_session_regs
for insert
to anon, authenticated
with check (true);

drop policy if exists "survey_session_regs_update" on public.survey_session_regs;
create policy "survey_session_regs_update"
on public.survey_session_regs
for update
to anon, authenticated
using (true)
with check (true);

drop policy if exists "contact_regs_insert" on public.contact_regs;
create policy "contact_regs_insert"
on public.contact_regs
for insert
to anon, authenticated
with check (true);
