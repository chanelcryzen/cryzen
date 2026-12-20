-- CRYZEN secure attachment migration for existing Supabase projects.
-- Safe to re-run: columns and policies are created idempotently.

alter table public.messages add column if not exists attachment_path text;
alter table public.group_messages add column if not exists attachment_path text;

-- Recover object paths from older signed URLs where possible.
update public.messages
set attachment_path=regexp_replace(split_part(attachment_url,'?',1), '^.*/storage/v1/object/sign/cryzen-files/', '')
where attachment_path is null
  and attachment_url like '%/storage/v1/object/sign/cryzen-files/%';

update public.group_messages
set attachment_path=regexp_replace(split_part(attachment_url,'?',1), '^.*/storage/v1/object/sign/cryzen-files/', '')
where attachment_path is null
  and attachment_url like '%/storage/v1/object/sign/cryzen-files/%';

-- Let a group creator read the new group long enough to add their owner membership.
drop policy if exists "approved users read groups" on public.groups;
create policy "approved users read groups" on public.groups for select to authenticated
using(public.is_approved_user() and (public.is_group_member(id) or created_by=auth.uid()));

-- Keep the bucket private and allow only chat-scoped object paths.
update storage.buckets
set public=false, file_size_limit=2147483648
where id='cryzen-files';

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

-- Harden private call signaling: only the other participant can receive a signal.
drop policy if exists "call participants send signals" on public.call_signals;
create policy "call participants send signals" on public.call_signals for insert to authenticated
with check(public.is_approved_user() and sender_id=auth.uid() and recipient_id<>auth.uid() and public.is_conversation_member(conversation_id) and exists(select 1 from public.conversations c where c.id=conversation_id and recipient_id in (c.user1,c.user2)));
