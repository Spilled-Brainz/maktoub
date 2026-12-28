-- Ready-written WhatsApp messages for the founder: call moved, day-before reminder, report ready, payment verified.
-- Rows go to maktoub_notification_outbox; the n8n alert workflow words them and sends them to the founder's
-- Telegram with a wa.me button. Nothing here writes to a client.
alter table public.maktoub_notification_outbox drop constraint if exists maktoub_notification_outbox_kind_check;
alter table public.maktoub_notification_outbox add constraint maktoub_notification_outbox_kind_check check (kind in (
  'signup','event_interest','booking_request','booking_approved','booking_declined','onboarding_signed','onboarding_submitted',
  'onboarding_payment_reported','onboarding_test_six_factor','onboarding_test_dark_triad',
  'booking_moved','booking_reminder','report_ready','payment_verified'));

-- Never blocks the change that caused it: a failed alert is only a warning.
create or replace function public.maktoub_queue_client_message() returns trigger
language plpgsql security definer set search_path to '' as $f$
declare v_person uuid; v_kind text; v_event text; v_test boolean := false;
begin
  if tg_table_name = 'maktoub_intake_bookings' then
    if new.starts_at is distinct from old.starts_at and new.status in ('pending','accepted') and new.starts_at > now() then
      v_person := new.person_id; v_kind := 'booking_moved';
      v_event := new.id || '|' || extract(epoch from new.starts_at)::bigint;
    end if;
  elsif tg_table_name = 'maktoub_enrolments' then
    v_person := new.person_id; v_test := coalesce(new.is_test, false);
    if new.payment_verified_at is not null and old.payment_verified_at is null then v_kind := 'payment_verified'; v_event := 'enrolment|' || new.id || '|payment';
    elsif new.balance_verified_at is not null and old.balance_verified_at is null then v_kind := 'payment_verified'; v_event := 'enrolment|' || new.id || '|balance';
    elsif new.voice_addon_verified_at is not null and old.voice_addon_verified_at is null then v_kind := 'payment_verified'; v_event := 'enrolment|' || new.id || '|voice';
    end if;
  elsif tg_table_name = 'maktoub_onboarding' then
    v_person := new.person_id; v_test := coalesce(new.is_test, false);
    if new.payment_verified_at is not null and old.payment_verified_at is null then v_kind := 'payment_verified'; v_event := 'onboarding|' || new.id || '|payment'; end if;
  elsif new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    v_kind := 'report_ready';
    if tg_table_name = 'maktoub_voice_reports' then
      select person_id, coalesce(is_test, false) into v_person, v_test from public.maktoub_enrolments where id = new.enrolment_id;
      v_event := 'enrolment|' || new.enrolment_id || '|report';
    else
      select person_id, coalesce(is_test, false) into v_person, v_test from public.maktoub_onboarding where id = new.onboarding_id;
      v_event := 'onboarding|' || new.onboarding_id || '|report';
    end if;
  end if;
  if v_kind is not null and v_person is not null and not v_test then
    insert into public.maktoub_notification_outbox(person_id, kind, event_id) values (v_person, v_kind, v_event)
    on conflict (person_id, kind, event_id) do nothing;
  end if;
  return null;
exception when others then
  raise warning 'maktoub_queue_client_message: %', sqlerrm;
  return null;
end $f$;
revoke all on function public.maktoub_queue_client_message() from public, anon, authenticated;

create or replace trigger maktoub_message_moved after update of starts_at on public.maktoub_intake_bookings for each row execute function public.maktoub_queue_client_message();
create or replace trigger maktoub_message_enrolment_paid after update on public.maktoub_enrolments for each row execute function public.maktoub_queue_client_message();
create or replace trigger maktoub_message_onboarding_paid after update on public.maktoub_onboarding for each row execute function public.maktoub_queue_client_message();
create or replace trigger maktoub_message_voice_report after insert or update on public.maktoub_voice_reports for each row execute function public.maktoub_queue_client_message();
create or replace trigger maktoub_message_onboarding_report after insert or update on public.maktoub_onboarding_reports for each row execute function public.maktoub_queue_client_message();

-- The day before, between 09:00 and 20:59 Dubai. One per tick, so each alert is sent before the next is queued.
-- A call approved today for tomorrow is skipped: its confirmation has only just gone out.
create or replace function public.maktoub_queue_reminder() returns void
language sql security definer set search_path to '' as $f$
  insert into public.maktoub_notification_outbox(person_id, kind, event_id)
  select b.person_id, 'booking_reminder', b.id || '|' || extract(epoch from b.starts_at)::bigint
  from public.maktoub_intake_bookings b
  where b.status = 'accepted'
    and (b.starts_at at time zone 'Asia/Dubai')::date = (now() at time zone 'Asia/Dubai')::date + 1
    and extract(hour from now() at time zone 'Asia/Dubai') between 9 and 20
    and (b.accepted_at is null or (b.accepted_at at time zone 'Asia/Dubai')::date < (now() at time zone 'Asia/Dubai')::date)
    and not exists (select 1 from public.maktoub_notification_outbox o where o.person_id = b.person_id and o.kind = 'booking_reminder'
      and o.event_id = b.id || '|' || extract(epoch from b.starts_at)::bigint)
  order by b.starts_at limit 1
  on conflict (person_id, kind, event_id) do nothing $f$;
revoke all on function public.maktoub_queue_reminder() from public, anon, authenticated;
select cron.schedule('maktoub-day-before-reminder', '*/10 5-16 * * *', 'select public.maktoub_queue_reminder()');

create or replace function public.maktoub_next_notification() returns jsonb
language plpgsql security definer set search_path to '' as $f$
declare o record; p record; b public.maktoub_intake_bookings%rowtype; ob public.maktoub_onboarding%rowtype; en public.maktoub_enrolments%rowtype;
  v_token text; v_site text := 'https://maktoub.app'; v_ref text; v_part text; v_verified timestamptz;
begin
  select * into o from public.maktoub_notification_outbox where sent_at is null order by created_at limit 1 for update skip locked;
  if not found then return null; end if;
  select full_name, normalized_phone, city, source, source_detail, interest_matchmaking, interest_social, interest_events into p
    from public.maktoub_people where id = o.person_id;
  if o.kind like 'booking_%' and split_part(o.event_id, '|', 1) ~ '^[0-9a-f-]{36}$' then
    select * into b from public.maktoub_intake_bookings where id = split_part(o.event_id, '|', 1)::uuid;
  end if;
  if o.kind like 'onboarding_%' and o.event_id ~ '^[0-9a-f-]{36}$' then
    select * into ob from public.maktoub_onboarding where id = o.event_id::uuid;
  end if;
  if o.kind in ('payment_verified', 'report_ready') and split_part(o.event_id, '|', 2) ~ '^[0-9a-f-]{36}$' then
    v_ref := split_part(o.event_id, '|', 2); v_part := split_part(o.event_id, '|', 3);
    if o.event_id like 'enrolment|%' then
      select * into en from public.maktoub_enrolments where id = v_ref::uuid;
      v_verified := case v_part when 'balance' then en.balance_verified_at when 'voice' then en.voice_addon_verified_at else en.payment_verified_at end;
    else
      select * into ob from public.maktoub_onboarding where id = v_ref::uuid;
      v_verified := ob.payment_verified_at;
    end if;
  end if;
  if o.kind = 'booking_request' and b.id is not null and b.status = 'pending' then
    v_token := encode(extensions.gen_random_bytes(32), 'hex');
    update public.maktoub_intake_bookings set action_token_hash = encode(extensions.digest(v_token, 'sha256'), 'hex'),
      action_token_expires_at = b.starts_at where id = b.id;
  end if;
  return jsonb_build_object(
    'outbox_id', o.id, 'kind', o.kind,
    'created_riyadh', to_char(o.created_at at time zone 'Asia/Riyadh', 'Dy DD Mon YYYY, HH24:MI'),
    'name', coalesce(ob.intake->>'full_name', en.intake->>'full_name', ob.invited_name, en.invited_name, p.full_name, 'Member'), 'phone', coalesce(en.invited_phone, ob.invited_phone, p.normalized_phone),
    'city', p.city,
    'source', concat_ws(' / ', p.source, p.source_detail),
    'interests', concat_ws(', ', case when p.interest_matchmaking then 'matchmaking' end, case when p.interest_social then 'social club' end, case when p.interest_events then 'events' end),
    'booking_id', b.id, 'booking_status', b.status, 'starts_at', b.starts_at, 'ends_at', b.ends_at, 'meet_url', b.meet_url,
    'provider_event_id', b.provider_event_id,
    'session_kind', coalesce(b.session_kind, 'intake'),
    'booking_phone', coalesce(b.booking_phone_e164, case when b.id is not null then p.normalized_phone end),
    'starts_riyadh', to_char(b.starts_at at time zone 'Asia/Riyadh', 'Dy DD Mon YYYY, HH24:MI'),
    'decision_url', case when v_token is not null then v_site || '/book/decision/#id=' || b.id || '&t=' || v_token end)
  || jsonb_build_object(
    'message_part', v_part, 'verified_at', v_verified,
    'onboarding_ref', ob.reference_code,
    'onboarding_status', case when ob.id is null then null
      when ob.payment_verified_at is not null then 'payment verified'
      when ob.payment_reported_at is not null then 'transfer reported, verify in bank'
      when ob.voice_submitted_at is not null then 'details and voice submitted, awaiting transfer'
      when ob.intake_submitted_at is not null then 'details submitted'
      when ob.signed_at is not null then 'agreement signed' else 'invited' end,
    'console_url', case when ob.id is not null then v_site || '/onboard/admin/#' || ob.id end,
    'voice_url', case when o.kind = 'onboarding_submitted' and ob.voice_share_expires_at > now() then ob.voice_share_url end,
    'voice_seconds', case when o.kind = 'onboarding_submitted' then ob.voice_duration_seconds end);
end $f$;
