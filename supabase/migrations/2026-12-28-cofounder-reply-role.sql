-- /careers/ can hold several roles; each reply records the one it answers.
alter table public.maktoub_cofounder_replies add column if not exists role text not null default 'cto' check (char_length(role) between 1 and 40);

-- Applied separately as cofounder_reply_profile: verification links, "why you", and the time they ask to meet.
alter table public.maktoub_cofounder_replies
  add column if not exists github text check (char_length(github) <= 200),
  add column if not exists linkedin text check (char_length(linkedin) <= 200),
  add column if not exists why text check (char_length(why) <= 1000),
  add column if not exists meet_at timestamptz,
  add column if not exists time_zone text check (char_length(time_zone) <= 60);
