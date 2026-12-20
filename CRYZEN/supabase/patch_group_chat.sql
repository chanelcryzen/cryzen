-- CRYZEN group-chat patch for existing Supabase projects.
-- Re-runnable after the base schema has been installed.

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

-- A creator must be able to read the group row before inserting their owner membership.
drop policy if exists "approved users read groups" on public.groups;
create policy "approved users read groups" on public.groups for select to authenticated
using(public.is_approved_user() and (public.is_group_member(id) or created_by=auth.uid()));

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

do $$
begin
  alter publication supabase_realtime add table public.group_messages;
exception when duplicate_object then null;
end $$;

update storage.buckets set file_size_limit=2147483648 where id='cryzen-files';
