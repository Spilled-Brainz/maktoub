-- Lumi affirmations: a client's own register and the founder's lines for them.
--
-- The founder writes core lines for one client (kept word for word); Lumi drafts a register for that client from
-- the Lumi doctrine and the founder's style, using only what the client can already see (intake, published report,
-- check-ins). Nothing reaches the client until the founder approves it. Once approved, the client's Lumi speaks in
-- that register, sends a morning affirmation on Telegram, closes the evening check-in with one, and gives one on
-- /affirm. The text is personal and lives only in this table, never in the repository.
create table public.maktoub_lumi_client_voice (
  enrolment_id uuid primary key references public.maktoub_enrolments(id) on delete cascade,
  core text not null default '' check (length(core) <= 6000),
  register text not null default '' check (length(register) <= 20000),
  status text not null default 'draft' check (status in ('draft', 'approved', 'paused')),
  drafted_at timestamptz,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger maktoub_lumi_client_voice_touch before update on public.maktoub_lumi_client_voice
  for each row execute function public.maktoub_lumi_touch();
alter table public.maktoub_lumi_client_voice enable row level security;
revoke all on public.maktoub_lumi_client_voice from public, anon, authenticated;

-- The morning affirmation on Telegram: on by default once affirmations are approved, at a time the client chooses.
alter table public.maktoub_lumi_links add column morning_on boolean not null default true;
alter table public.maktoub_lumi_links add column morning_time time not null default '08:00';
alter table public.maktoub_lumi_links add column last_morning_day date;
