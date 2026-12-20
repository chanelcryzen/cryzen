-- CRYZEN Supabase foundation
-- Run this file once in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  username text unique,
  avatar_url text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  role text not null default 'member' check (role in ('member','admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id,email,full_name)
  values (new.id,new.email,coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name',''));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user1 uuid not null references public.profiles(id) on delete cascade,
  user2 uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint conversations_distinct_users check (user1 <> user2),
  constraint conversations_unique_pair unique (user1,user2)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  content text not null default '',
  attachment_url text,
  attachment_path text,
  attachment_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text default '',
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  member_role text not null default 'member' check (member_role in ('owner','admin','member')),
  joined_at timestamptz not null default now(),
  primary key (group_id,user_id)
);

create table if not exists public.group_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  content text not null default '',
  attachment_url text,
  attachment_name text,
  created_at timestamptz not null default now()
);

alter table public.messages add column if not exists attachment_path text;
alter table public.group_messages add column if not exists attachment_path text;

-- Private call signaling. A production deployment should add a TURN server
-- and a trusted server-side token/signaling service for reliable calling.
create table if not exists public.call_signals (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  signal jsonb not null,
  created_at timestamptz not null default now()
);

create or replace function public.is_approved_user()
returns boolean language sql stable security definer set search_path=public
as $$
  select exists(select 1 from public.profiles p where p.id=auth.uid() and (p.status='approved' or p.role='admin'));
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path=public
as $$
  select exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin');
$$;

create or replace function public.is_conversation_member(cid uuid)
returns boolean language sql stable security definer set search_path=public
as $$
  select exists(select 1 from public.conversations c where c.id=cid and auth.uid() in (c.user1,c.user2));
$$;

create or replace function public.is_group_member(gid uuid)
returns boolean language sql stable security definer set search_path=public
as $$
  select exists(select 1 from public.group_members gm where gm.group_id=gid and gm.user_id=auth.uid());
$$;

alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_messages enable row level security;
alter table public.call_signals enable row level security;

drop policy if exists "profiles read self or approved directory" on public.profiles;
create policy "profiles read self or approved directory" on public.profiles for select to authenticated
using (id=auth.uid() or (public.is_approved_user() and (status='approved' or role='admin')) or public.is_admin());
drop policy if exists "admin manage profiles" on public.profiles;
create policy "admin manage profiles" on public.profiles for all to authenticated using(public.is_admin()) with check(public.is_admin());

drop policy if exists "approved users read conversations" on public.conversations;
create policy "approved users read conversations" on public.conversations for select to authenticated
using(public.is_approved_user() and auth.uid() in (user1,user2));
drop policy if exists "approved users create conversations" on public.conversations;
create policy "approved users create conversations" on public.conversations for insert to authenticated
with check(public.is_approved_user() and auth.uid() in (user1,user2) and exists(select 1 from public.profiles p where p.id=user1 and (p.status='approved' or p.role='admin')) and exists(select 1 from public.profiles p where p.id=user2 and (p.status='approved' or p.role='admin')));

drop policy if exists "conversation members read messages" on public.messages;
create policy "conversation members read messages" on public.messages for select to authenticated
using(public.is_approved_user() and public.is_conversation_member(conversation_id));
drop policy if exists "conversation members send messages" on public.messages;
create policy "conversation members send messages" on public.messages for insert to authenticated
with check(public.is_approved_user() and sender_id=auth.uid() and public.is_conversation_member(conversation_id));

drop policy if exists "approved users read groups" on public.groups;
create policy "approved users read groups" on public.groups for select to authenticated
using(public.is_approved_user() and (public.is_group_member(id) or created_by=auth.uid()));
drop policy if exists "approved users create groups" on public.groups;
create policy "approved users create groups" on public.groups for insert to authenticated
with check(public.is_approved_user() and created_by=auth.uid());
drop policy if exists "group members read membership" on public.group_members;
create policy "group members read membership" on public.group_members for select to authenticated
using(public.is_approved_user() and public.is_group_member(group_id));
drop policy if exists "group owner adds members" on public.group_members;
create policy "group owner adds members" on public.group_members for insert to authenticated
with check (
  public.is_approved_user()
  and (
    (user_id=auth.uid() and exists(select 1 from public.groups g where g.id=public.group_members.group_id and g.created_by=auth.uid()))
    or public.is_admin()
    or exists(select 1 from public.group_members gm where gm.group_id=public.group_members.group_id and gm.user_id=auth.uid() and gm.member_role in ('owner','admin'))
  )
);
drop policy if exists "group members read group messages" on public.group_messages;
create policy "group members read group messages" on public.group_messages for select to authenticated
using(public.is_approved_user() and public.is_group_member(group_id));
drop policy if exists "group members send group messages" on public.group_messages;
create policy "group members send group messages" on public.group_messages for insert to authenticated
with check(public.is_approved_user() and sender_id=auth.uid() and public.is_group_member(group_id));

drop policy if exists "call participants read signals" on public.call_signals;
create policy "call participants read signals" on public.call_signals for select to authenticated
using(public.is_approved_user() and (sender_id=auth.uid() or recipient_id=auth.uid()));
drop policy if exists "call participants send signals" on public.call_signals;
create policy "call participants send signals" on public.call_signals for insert to authenticated
with check(public.is_approved_user() and sender_id=auth.uid() and recipient_id<>auth.uid() and public.is_conversation_member(conversation_id) and exists(select 1 from public.conversations c where c.id=conversation_id and recipient_id in (c.user1,c.user2)));

-- Enable realtime for live chat and call signaling.
do $$
begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.call_signals;
exception when duplicate_object then null;
end $$;

-- Storage bucket for member uploads.
insert into storage.buckets (id,name,public,file_size_limit)
values ('cryzen-files','cryzen-files',false,2147483648)
on conflict (id) do update set file_size_limit=2147483648;

drop policy if exists "approved users upload cryzen files" on storage.objects;
create policy "approved users upload cryzen files" on storage.objects for insert to authenticated
with check (
  bucket_id='cryzen-files'
  and public.is_approved_user()
  and (storage.foldername(name))[1]=auth.uid()::text
  and case
    when (storage.foldername(name))[2]='private' then public.is_conversation_member(((storage.foldername(name))[3])::uuid)
    when (storage.foldername(name))[2]='group' then public.is_group_member(((storage.foldername(name))[3])::uuid)
    else false
  end
);
drop policy if exists "approved users read cryzen files" on storage.objects;
create policy "approved users read cryzen files" on storage.objects for select to authenticated
using (
  bucket_id='cryzen-files'
  and public.is_approved_user()
  and (
    case
      when (storage.foldername(name))[2]='private' then public.is_conversation_member(((storage.foldername(name))[3])::uuid)
      when (storage.foldername(name))[2]='group' then public.is_group_member(((storage.foldername(name))[3])::uuid)
      else false
    end
    or exists(select 1 from public.messages msg where msg.attachment_path=storage.objects.name and public.is_conversation_member(msg.conversation_id))
    or exists(select 1 from public.group_messages gm where gm.attachment_path=storage.objects.name and public.is_group_member(gm.group_id))
  )
);

-- After registering your own account, run this once to make it the first admin:
-- update public.profiles set role='admin', status='approved' where email='YOUR_EMAIL_HERE';

do $$
begin
  alter publication supabase_realtime add table public.group_messages;
exception when duplicate_object then null;
end $$;
