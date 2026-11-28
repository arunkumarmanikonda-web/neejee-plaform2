create table private.sakhi_guest_contacts (
  request_id uuid primary key,
  name text not null,
  email text not null,
  phone text not null,
  created_at timestamptz not null default now()
);
create table private.sakhi_preferences (
  user_id text primary key references public."User"(id) on delete cascade,
  birthday text,
  anniversary text,
  last_invited_at timestamptz
);
alter table private.sakhi_guest_contacts enable row level security;
alter table private.sakhi_preferences enable row level security;
revoke all on private.sakhi_guest_contacts, private.sakhi_preferences from public, anon, authenticated;
