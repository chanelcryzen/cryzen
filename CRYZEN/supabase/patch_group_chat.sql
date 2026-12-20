-- CRYZEN schema patch: repair SQL function quoting and enable group chat realtime.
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

do $$
begin
  alter publication supabase_realtime add table public.group_messages;
exception when duplicate_object then null;
end $$;

-- Limit group membership changes to group owners/admins or self-join by the creator.
drop policy if exists "group owner adds members" on public.group_members;
create policy "group owner adds members" on public.group_members for insert to authenticated
with check (
  public.is_approved_user()
  and (
    (user_id=auth.uid() and exists(select 1 from public.groups g where g.id=group_id and g.created_by=auth.uid()))
    or public.is_admin()
    or exists(select 1 from public.group_members gm where gm.group_id=public.group_members.group_id and gm.user_id=auth.uid() and gm.member_role in ('owner','admin'))
  )
);

-- A sender can only attach a file path belonging to their own storage folder.
drop policy if exists "approved users upload cryzen files" on storage.objects;
create policy "approved users upload cryzen files" on storage.objects for insert to authenticated
with check(bucket_id='cryzen-files' and public.is_approved_user() and (storage.foldername(name))[1]=auth.uid()::text);

drop policy if exists "approved users read cryzen files" on storage.objects;
create policy "approved users read cryzen files" on storage.objects for select to authenticated
using(bucket_id='cryzen-files' and public.is_approved_user());

-- TUS resumable uploads use the same private bucket and approved-member upload policy.\n-- Raise the CRYZEN Storage bucket cap to 2 GiB (requires provider plan/API support).
update storage.buckets set file_size_limit=2147483648 where id='cryzen-files';
