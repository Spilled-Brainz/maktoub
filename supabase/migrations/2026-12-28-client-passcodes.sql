-- Client passcodes. A private link is no longer enough on its own.
--
-- When a client chooses a passcode, the door function derives a new key from link + passcode + server pepper and
-- this function swaps it in as the record's invite_token_hash. From then on the bare link opens nothing in any
-- function (portal, report, booking, Lumi); link + passcode gives the same key back on any device.
-- The passcode itself is never stored. Reset = "Reissue link" in the console: a new link has no passcode yet.
create table public.maktoub_doors (
  link_token_hash text primary key check (link_token_hash ~ '^[0-9a-f]{64}$'),
  key_hash        text not null check (key_hash ~ '^[0-9a-f]{64}$'),
  enrolment_id    uuid unique references public.maktoub_enrolments(id) on delete cascade,
  onboarding_id   uuid unique references public.maktoub_onboarding(id) on delete cascade,
  created_at      timestamptz not null default now(),
  check (num_nonnulls(enrolment_id, onboarding_id) = 1)
);
alter table public.maktoub_doors enable row level security;
revoke all on public.maktoub_doors from anon, authenticated;
grant select, insert, update, delete on public.maktoub_doors to service_role;

insert into public.maktoub_internal_config (key, value)
values ('door_pepper', encode(extensions.gen_random_bytes(32), 'hex')) on conflict (key) do nothing;

-- One transaction: the link stops working and the passcode starts working together, or neither does.
create function public.maktoub_door_set(p_link_hash text, p_key_hash text) returns boolean
language plpgsql set search_path = '' as $$
declare v_en uuid; v_ob uuid;
begin
  -- An unlocked device holds the key, not the link. Locking the key again would break the client's own link.
  if exists (select 1 from public.maktoub_doors where key_hash = p_link_hash) then return false; end if;
  update public.maktoub_enrolments set invite_token_hash = p_key_hash
   where invite_token_hash = p_link_hash and revoked_at is null and (signed_at is not null or invite_expires_at > now())
  returning id into v_en;
  if v_en is null then
    update public.maktoub_onboarding set invite_token_hash = p_key_hash
     where invite_token_hash = p_link_hash and revoked_at is null and (signed_at is not null or invite_expires_at > now())
    returning id into v_ob;
  end if;
  if v_en is null and v_ob is null then return false; end if;
  delete from public.maktoub_doors where enrolment_id = v_en or onboarding_id = v_ob;
  insert into public.maktoub_doors (link_token_hash, key_hash, enrolment_id, onboarding_id) values (p_link_hash, p_key_hash, v_en, v_ob);
  if v_en is not null then
    insert into public.maktoub_enrolment_events (enrolment_id, actor, action, detail) values (v_en, 'client', 'passcode_set', '{}');
  else
    insert into public.maktoub_onboarding_events (onboarding_id, actor, action, detail) values (v_ob, 'client', 'passcode_set', '{}');
  end if;
  return true;
end $$;
revoke all on function public.maktoub_door_set(text, text) from public, anon, authenticated;
grant execute on function public.maktoub_door_set(text, text) to service_role;
