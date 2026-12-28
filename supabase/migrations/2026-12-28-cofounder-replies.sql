-- Replies to the co-founder letter on /careers/. Kept apart from maktoub_people on purpose:
-- candidates are never matchmaking clients. Only the maktoub-cofounder edge function writes here.
create table if not exists public.maktoub_cofounder_replies (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  full_name text not null check (char_length(full_name) between 1 and 150),
  contact text not null check (char_length(contact) between 3 and 254),
  built_link text not null check (char_length(built_link) between 4 and 500),
  answer text not null check (char_length(answer) between 1 and 1500),
  consented_at timestamptz not null default now(),
  telegram_sent_at timestamptz
);
alter table public.maktoub_cofounder_replies enable row level security;
revoke all on public.maktoub_cofounder_replies from anon, authenticated;
grant select, insert, update, delete on public.maktoub_cofounder_replies to service_role;
comment on table public.maktoub_cofounder_replies is 'Replies to the co-founder letter (/careers/). Separate from matchmaking people.';
