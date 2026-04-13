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
