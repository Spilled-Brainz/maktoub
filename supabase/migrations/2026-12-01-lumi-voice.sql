-- The founder's Lumi voice, kept in the database rather than in this public repository.
--
-- Keys used by maktoub-companion (founder rooms only, web and Telegram):
--   core_doctrine          the Lumi doctrine that holds in every mode
--   founder_manifestation  the founder's personal register ("delusion set on reality")
--   founder_anchor         dated, revisable context the founder has shared, and their own visualisation
-- The text itself is personal and is written directly into the table, never committed here.
-- Editing a row changes Lumi's voice within five minutes, with no redeploy.
create table public.maktoub_lumi_voice (
  key text primary key check (key ~ '^[a-z_]{3,40}$'),
  body text not null check (length(body) between 1 and 60000),
  note text,
  updated_at timestamptz not null default now()
);
alter table public.maktoub_lumi_voice enable row level security;
revoke all on public.maktoub_lumi_voice from public, anon, authenticated;
