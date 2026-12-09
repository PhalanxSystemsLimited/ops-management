-- =============================================================================
--  Dec 2026 additions: profile photos, email notifications, task checklists.
--  Safe to run more than once. Run it in Supabase → SQL Editor → New query.
--  (Also included at the end of supabase/schema.sql for fresh installs.)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- A. Email notifications
-- -----------------------------------------------------------------------------
-- Per-user opt-out (on by default).
alter table public.profiles add column if not exists email_notifications boolean not null default true;

-- When a notification was handed to the email sender. Existing rows are marked as
-- already handled (the default fills them in), so enabling this never emails old events.
alter table public.notifications add column if not exists emailed_at timestamptz default now();
alter table public.notifications alter column emailed_at drop default;
create index if not exists notifications_email_queue_idx on public.notifications (created_at) where emailed_at is null;

-- Atomically claim a batch of un-emailed notifications (two senders never get the same row).
create or replace function public.claim_email_notifications(p_types text[], p_limit integer default 25)
returns setof public.notifications
language sql
security definer
set search_path = public
as $$
  update public.notifications n
     set emailed_at = now()
   where n.id in (
     select q.id
       from public.notifications q
      where q.emailed_at is null
        and q.type = any (p_types)
        and q.created_at > now() - interval '6 hours'
      order by q.created_at
      limit greatest(1, least(p_limit, 100))
      for update skip locked
   )
  returning n.*;
$$;
revoke execute on function public.claim_email_notifications(text[], integer) from public, anon, authenticated;
grant execute on function public.claim_email_notifications(text[], integer) to service_role;

-- -----------------------------------------------------------------------------
-- B. Profile photos: public bucket, each user writes only inside <their id>/
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "avatars: upload own" on storage.objects;
create policy "avatars: upload own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "avatars: update own" on storage.objects;
create policy "avatars: update own" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "avatars: delete own" on storage.objects;
create policy "avatars: delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- -----------------------------------------------------------------------------
-- C. Task checklists (subtasks)
-- -----------------------------------------------------------------------------
create table if not exists public.task_checklist_items (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null,
  title       text not null,
  is_done     boolean not null default false,
  position    double precision not null default 0,
  created_by  uuid,
  done_by     uuid,
  done_at     timestamptz,
  created_at  timestamptz not null default now(),
  constraint task_checklist_items_title_check check (char_length(btrim(title)) between 1 and 300),
  constraint task_checklist_items_task_id_fkey    foreign key (task_id)    references public.tasks (id)    on delete cascade,
  constraint task_checklist_items_created_by_fkey foreign key (created_by) references public.profiles (id) on delete set null,
  constraint task_checklist_items_done_by_fkey    foreign key (done_by)    references public.profiles (id) on delete set null
);
create index if not exists task_checklist_items_task_idx on public.task_checklist_items (task_id, position);

-- Developers may only tick/untick items on their own tasks; staff may edit anything.
-- Who/when is stamped by the server.
create or replace function public.task_checklist_items_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := now();
    new.title := btrim(new.title);
    if new.is_done then
      new.done_by := auth.uid();
      new.done_at := now();
    else
      new.done_by := null;
      new.done_at := null;
    end if;
    return new;
  end if;

  if auth.uid() is not null and not public.is_staff() then
    if new.title is distinct from old.title or new.position is distinct from old.position or new.task_id is distinct from old.task_id then
      raise exception 'Developers can only tick checklist items';
    end if;
  end if;
  new.id := old.id;
  new.task_id := old.task_id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.title := btrim(new.title);
  if new.is_done is distinct from old.is_done then
    if new.is_done then
      new.done_by := auth.uid();
      new.done_at := now();
    else
      new.done_by := null;
      new.done_at := null;
    end if;
  else
    new.done_by := old.done_by;
    new.done_at := old.done_at;
  end if;
  return new;
end $$;

drop trigger if exists task_checklist_items_guard on public.task_checklist_items;
create trigger task_checklist_items_guard
  before insert or update on public.task_checklist_items
  for each row execute function public.task_checklist_items_guard();

alter table public.task_checklist_items enable row level security;
grant select, insert, update, delete on public.task_checklist_items to authenticated;
grant all on public.task_checklist_items to service_role;

drop policy if exists "checklist: read when task visible" on public.task_checklist_items;
create policy "checklist: read when task visible" on public.task_checklist_items
  for select to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_id));

drop policy if exists "checklist: staff insert" on public.task_checklist_items;
create policy "checklist: staff insert" on public.task_checklist_items
  for insert to authenticated
  with check ((select public.is_staff()) and exists (select 1 from public.tasks t where t.id = task_id));

drop policy if exists "checklist: staff or assignee update" on public.task_checklist_items;
create policy "checklist: staff or assignee update" on public.task_checklist_items
  for update to authenticated
  using (
    (select public.is_staff())
    or exists (select 1 from public.tasks t where t.id = task_id and t.assigned_to = (select auth.uid()))
  )
  with check (
    (select public.is_staff())
    or exists (select 1 from public.tasks t where t.id = task_id and t.assigned_to = (select auth.uid()))
  );

drop policy if exists "checklist: staff delete" on public.task_checklist_items;
create policy "checklist: staff delete" on public.task_checklist_items
  for delete to authenticated
  using ((select public.is_staff()));

-- Live updates
alter table public.task_checklist_items replica identity full;
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'task_checklist_items'
  ) then
    alter publication supabase_realtime add table public.task_checklist_items;
  end if;
end $$;
