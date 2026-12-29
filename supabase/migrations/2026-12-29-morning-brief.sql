-- One set of business facts for the founder, read by the 08:30 brief and by master Lumi.
-- First names only; no phone numbers, emails, intake answers, check-ins, scores or medical data.

-- The founder's own Google Calendar, with titles. Service role only. Maktoub calls are left out: they come from bookings.
create table if not exists public.maktoub_founder_agenda (
  event_id text primary key, title text not null, starts_at timestamptz not null, ends_at timestamptz not null,
  all_day boolean not null default false, synced_at timestamptz not null default now());
alter table public.maktoub_founder_agenda enable row level security;
revoke all on public.maktoub_founder_agenda from public, anon, authenticated;
grant select, insert, update, delete on public.maktoub_founder_agenda to service_role;

create or replace function public.maktoub_replace_founder_agenda(p_events jsonb) returns integer
language plpgsql security definer set search_path to '' as $f$
declare v_count integer;
begin
  if jsonb_typeof(p_events) <> 'array' then raise exception 'events must be an array'; end if;
  delete from public.maktoub_founder_agenda where true;
  insert into public.maktoub_founder_agenda(event_id, title, starts_at, ends_at, all_day)
  select distinct on (e->>'id') e->>'id', left(coalesce(nullif(trim(e->>'t'), ''), 'Busy'), 200), (e->>'s')::timestamptz, (e->>'e')::timestamptz, coalesce((e->>'d')::boolean, false)
  from jsonb_array_elements(p_events) e
  where e->>'id' is not null and (e->>'e')::timestamptz > (e->>'s')::timestamptz
    and not exists (select 1 from public.maktoub_intake_bookings b where b.provider_event_id = e->>'id');
  get diagnostics v_count = row_count;
  insert into public.maktoub_internal_config(key, value) values ('founder_agenda_synced', now()::text)
  on conflict (key) do update set value = excluded.value;
  return v_count;
end $f$;
revoke all on function public.maktoub_replace_founder_agenda(jsonb) from public, anon, authenticated;
grant execute on function public.maktoub_replace_founder_agenda(jsonb) to service_role;

create or replace function public.maktoub_founder_facts(p_days integer default 7, p_now timestamptz default now()) returns jsonb
language sql stable security definer set search_path to '' as $f$
with t as (
  select (p_now at time zone 'Asia/Dubai')::date as today,
         ((p_now at time zone 'Asia/Dubai')::date::timestamp at time zone 'Asia/Dubai') as day_start
), w as (
  select today, day_start, day_start + make_interval(days => least(greatest(p_days, 1), 31)) as until from t
), bk as (
  select b.*, split_part(trim(coalesce(p.full_name, 'Member')), ' ', 1) as first_name
  from public.maktoub_intake_bookings b left join public.maktoub_people p on p.id = b.person_id
), en as (
  select e.*, split_part(trim(e.invited_name), ' ', 1) as first_name, pr.name as programme,
    e.price_minor - case when e.payment_plan = 'split' then coalesce(e.balance_minor, 0) else 0 end as first_minor
  from public.maktoub_enrolments e left join public.maktoub_programmes pr on pr.code = e.programme_code
  where not coalesce(e.is_test, false) and e.revoked_at is null and e.stage <> 'cancelled'
), ob as (
  select o.*, split_part(trim(o.invited_name), ' ', 1) as first_name from public.maktoub_onboarding o
  where not coalesce(o.is_test, false) and o.revoked_at is null
    -- the same payment is carried over when a client moves to a programme record
    and not exists (select 1 from en where en.person_id = o.person_id)
), money as (
  select first_name, programme as what, currency, first_minor as minor, payment_reported_at as reported_at, payment_verified_at as verified_at, null::date as due_on, payment_reported_at is not null as open from en
  union all select first_name, programme || ', second transfer', currency, balance_minor, balance_reported_at, balance_verified_at, balance_due_on, true from en
    where payment_plan = 'split' and payment_verified_at is not null
  union all select first_name, 'Voice analysis', currency, voice_addon_minor, voice_addon_reported_at, voice_addon_verified_at, null, true from en
    where voice_addon_reported_at is not null and voice_addon_minor > 0
  union all select first_name, 'Onboarding', currency, price_minor, payment_reported_at, payment_verified_at, null, payment_reported_at is not null from ob
)
select jsonb_build_object(
  'today', w.today, 'today_name', to_char(w.today, 'FMDay'), 'timezone', 'Asia/Dubai',
  'calls', (select coalesce(jsonb_agg(jsonb_build_object('name', first_name, 'kind', case when session_kind = 'report_review' then 'report review' else 'intake call' end,
      'date', (starts_at at time zone 'Asia/Dubai')::date, 'day', to_char(starts_at at time zone 'Asia/Dubai', 'FMDy FMDD Mon'), 'time', to_char(starts_at at time zone 'Asia/Dubai', 'HH24:MI'),
      'minutes', round(extract(epoch from ends_at - starts_at) / 60), 'status', case status when 'accepted' then 'confirmed' else 'waiting for your approval' end, 'link', meet_url) order by starts_at), '[]'::jsonb)
    from bk where status in ('pending', 'accepted') and ends_at > p_now and starts_at < w.until),
  'approvals', (select coalesce(jsonb_agg(jsonb_build_object('name', first_name, 'day', to_char(starts_at at time zone 'Asia/Dubai', 'FMDy FMDD Mon'), 'time', to_char(starts_at at time zone 'Asia/Dubai', 'HH24:MI')) order by starts_at), '[]'::jsonb)
    from bk where status = 'pending' and starts_at > p_now),
  'calendar', (select coalesce(jsonb_agg(jsonb_build_object('title', title, 'date', greatest((starts_at at time zone 'Asia/Dubai')::date, w.today), 'day', to_char(starts_at at time zone 'Asia/Dubai', 'FMDy FMDD Mon'),
      'time', case when all_day then 'all day' else to_char(starts_at at time zone 'Asia/Dubai', 'HH24:MI') end, 'ends', case when all_day then null else to_char(ends_at at time zone 'Asia/Dubai', 'HH24:MI') end) order by starts_at), '[]'::jsonb)
    from public.maktoub_founder_agenda where ends_at > p_now and starts_at < w.until),
  'calendar_synced', (select to_char(value::timestamptz at time zone 'Asia/Dubai', 'FMDy FMDD Mon HH24:MI') from public.maktoub_internal_config where key = 'founder_agenda_synced'),
  'calendar_fresh', coalesce((select value::timestamptz > now() - interval '3 hours' from public.maktoub_internal_config where key = 'founder_agenda_synced'), false),
  'payments_to_verify', (select coalesce(jsonb_agg(jsonb_build_object('name', first_name, 'for', what, 'currency', currency, 'amount', minor / 100.0, 'reported', to_char(reported_at at time zone 'Asia/Dubai', 'FMDD Mon')) order by reported_at), '[]'::jsonb)
    from money where reported_at is not null and verified_at is null),
  'payments_owed', (select coalesce(jsonb_agg(jsonb_build_object('name', first_name, 'for', what, 'currency', currency, 'amount', minor / 100.0, 'due', due_on, 'due_label', to_char(due_on, 'FMDy FMDD Mon'), 'days_until_due', due_on - w.today) order by due_on nulls last), '[]'::jsonb)
    from money where open and reported_at is null and verified_at is null),
  'payments_received_last_60_days', (select coalesce(jsonb_agg(jsonb_build_object('name', first_name, 'for', what, 'currency', currency, 'amount', minor / 100.0, 'verified', (verified_at at time zone 'Asia/Dubai')::date) order by verified_at), '[]'::jsonb)
    from money where verified_at > p_now - interval '60 days'),
  'signed_not_paid', (select coalesce(jsonb_agg(first_name order by signed_at), '[]'::jsonb) from en where signed_at is not null and payment_reported_at is null and payment_verified_at is null),
  'reports_to_write', (select coalesce(jsonb_agg(x order by x->>'since'), '[]'::jsonb) from (
      select jsonb_build_object('name', first_name, 'since', (voice_submitted_at at time zone 'Asia/Dubai')::date) x from en where voice_submitted_at is not null
        and not exists (select 1 from public.maktoub_voice_reports r where r.enrolment_id = en.id and r.status = 'published')
      union all select jsonb_build_object('name', first_name, 'since', (voice_submitted_at at time zone 'Asia/Dubai')::date) from ob where voice_submitted_at is not null and report_delivered_at is null
        and not exists (select 1 from public.maktoub_onboarding_reports r where r.onboarding_id = ob.id and r.status = 'published')) q),
  'clients', (select coalesce(jsonb_agg(jsonb_build_object('name', first_name, 'programme', programme, 'stage', case
      when stage = 'meeting_pending' and exists (select 1 from public.maktoub_founder_agenda g where g.ends_at > p_now and g.title ~* ('\m' || regexp_replace(en.first_name, '\W', '', 'g') || '\M')) then 'first meeting is in the calendar' 
      when stage = 'meeting_pending' then 'paid, first planning meeting not held yet' when stage = 'payment_reported' then 'transfer reported' else replace(stage, '_', ' ') end,
      'starts', start_date, 'ends', end_date) order by created_at), '[]'::jsonb) from en where signed_at is not null and stage <> 'completed'),
  'invited_not_signed', (select coalesce(jsonb_agg(first_name order by created_at), '[]'::jsonb) from en where signed_at is null)
) from w $f$;
revoke all on function public.maktoub_founder_facts(integer, timestamptz) from public, anon, authenticated;
grant execute on function public.maktoub_founder_facts(integer, timestamptz) to service_role;

-- Every 15 minutes from 08:00 to 11:45 Dubai on weekdays. The function sends once, from 08:30, and retries if a send failed.
create or replace function public.maktoub_brief_tick(p_mode text default 'due') returns bigint
language sql security definer set search_path to '' as $f$
  select net.http_post(url := 'https://pmjvpnqmklxxpswwvbmv.supabase.co/functions/v1/maktoub-companion',
    body := jsonb_build_object('brief', p_mode),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-lumi-cron', (select value from public.maktoub_internal_config where key = 'lumi_cron_secret')),
    timeout_milliseconds := 30000) $f$;
revoke all on function public.maktoub_brief_tick(text) from public, anon, authenticated;
select cron.schedule('maktoub-morning-brief', '*/15 4-7 * * 1-5', 'select public.maktoub_brief_tick()');
