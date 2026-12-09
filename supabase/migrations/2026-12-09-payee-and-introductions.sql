-- 9 December 2026
-- 1. Per-programme payee: a custom programme can be paid into a different account, in its own currency,
--    under a different seller name, without touching the global bank settings every other client sees.
--    Shape: { provider_name, provider_registration?, account_name, bank_name, iban, swift?, verified_at }
--    Real transfers stay blocked until verified_at is set, exactly like the global settings.
alter table public.maktoub_programmes add column if not exists payee jsonb;
alter table public.maktoub_programmes drop constraint if exists maktoub_programmes_payee_check;
alter table public.maktoub_programmes add constraint maktoub_programmes_payee_check check (
  payee is null or (jsonb_typeof(payee) = 'object'
    and (payee->>'iban' is null or payee->>'iban' ~ '^[A-Z]{2}[0-9]{2}[0-9A-Z]{11,30}$')
    and (payee->>'swift' is null or payee->>'swift' ~ '^[A-Z0-9]{8}([A-Z0-9]{3})?$')));

-- 2. Introductions. The match sees the client's (anonymised) profile on her own private link and decides.
--    The client's portal shows the introduction as pending until she says yes; her profile is revealed to him
--    only after her yes AND his signed agreement (its confidentiality clause covers what he learns about her).
create table if not exists public.maktoub_introductions (
  id uuid primary key default gen_random_uuid(),
  enrolment_id uuid not null references public.maktoub_enrolments(id) on delete cascade,
  match_person_id uuid references public.maktoub_people(id) on delete set null,
  match_first_name text not null check (length(match_first_name) between 1 and 60),
  token_hash text unique check (token_hash ~ '^[0-9a-f]{64}$'),
  token_expires_at timestamptz,
  status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'declined', 'withdrawn')),
  is_test boolean not null default false,
  for_match jsonb not null default '{}'::jsonb,   -- what she sees: his profile, anonymised
  for_client jsonb not null default '{}'::jsonb,  -- what he sees once she has said yes: her profile
  teaser jsonb not null default '{}'::jsonb,      -- what he sees while it is pending
  consent_version text, consent_sha256 text, consent_name text, consent_ip_hash text, consent_user_agent text,
  match_note text check (match_note is null or length(match_note) <= 2000),
  sent_at timestamptz, first_opened_at timestamptz, last_seen_at timestamptz, decided_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint intro_decided check (status not in ('accepted', 'declined') or decided_at is not null),
  constraint intro_consented check (status <> 'accepted' or (consent_sha256 is not null and consent_name is not null))
);
create index if not exists maktoub_introductions_enrolment on public.maktoub_introductions (enrolment_id);
alter table public.maktoub_introductions enable row level security;
revoke all on public.maktoub_introductions from anon, authenticated;

-- 3. The client reviews his own introduction material (what she will see) in his portal: approve, or ask for changes.
alter table public.maktoub_introductions
  add column if not exists client_approved_at timestamptz,
  add column if not exists client_feedback text check (client_feedback is null or length(client_feedback) <= 3000),
  add column if not exists client_feedback_at timestamptz;
