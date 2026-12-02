-- Master Lumi: the founder's own Lumi on Telegram as well as the web, one dated thread per day on Telegram,
-- and the founder's Telegram identity tied to the founder's account.
--
-- Room "founder_tg": the founder's private Telegram chat with the Lumi bot. Owner founder, no client attached.
-- Client records are never opened from Telegram (Telegram keeps its own copy of chats; clients were promised
-- their data goes only to Maktoub's database and the AI provider). Client tools run only on the web.

alter table public.maktoub_companion_threads drop constraint maktoub_companion_threads_room_check;
alter table public.maktoub_companion_threads add constraint maktoub_companion_threads_room_check
  check (room in ('private', 'client', 'self', 'telegram', 'group', 'founder_tg'));
alter table public.maktoub_companion_threads drop constraint companion_room_shape;
alter table public.maktoub_companion_threads add constraint companion_room_shape check (
  (owner = 'founder' and room = 'private'    and founder_uid is not null and enrolment_id is null and context_snapshot is null) or
  (owner = 'founder' and room = 'founder_tg' and founder_uid is not null and enrolment_id is null and context_snapshot is null) or
  (owner = 'founder' and room = 'client'     and founder_uid is not null and enrolment_id is not null) or
  (owner = 'client'  and room in ('self', 'telegram', 'group') and founder_uid is null and enrolment_id is not null)
);
create unique index maktoub_companion_threads_founder_day_idx on public.maktoub_companion_threads(founder_uid, room, period_start)
  where room = 'founder_tg';
create index maktoub_companion_messages_created_idx on public.maktoub_companion_messages(thread_id, created_at);

-- Which founder account the founder's Telegram messages belong to (so they appear on /lumi/ when signed in).
insert into public.maktoub_internal_config (key, value)
select 'lumi_founder_uid', u.id::text
from auth.users u join public.maktoub_admins a on a.user_id = u.id
where a.role = 'founder' and lower(u.email) = 'dee@deenaal.com'
on conflict (key) do update set value = excluded.value;
