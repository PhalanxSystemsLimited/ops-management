-- =============================================================================
--  Ops Management — Internal Task & Workflow Platform
--  Complete Supabase schema: enums, tables, RLS, triggers, RPCs, storage, realtime
--
--  Paste this whole file into the Supabase SQL Editor and click "Run".
--  It is idempotent: re-running it upgrades functions/policies in place without
--  touching existing data.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

-- -----------------------------------------------------------------------------
-- 1. Enum types
-- -----------------------------------------------------------------------------
do $$ begin
  create type public.user_role as enum ('super_admin', 'admin', 'dev');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.user_status as enum ('invited', 'active', 'deactivated');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.task_status as enum ('todo', 'in_progress', 'blocked', 'in_review', 'changes_requested', 'approved');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.task_priority as enum ('low', 'medium', 'high', 'urgent');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.task_update_type as enum ('comment', 'progress_log', 'submission', 'revision_request', 'approval', 'status_change');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.badge_criteria as enum ('approved_count', 'first_try_streak', 'early_delivery');
exception when duplicate_object then null; end $$;

-- -----------------------------------------------------------------------------
-- 2. Tables
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id                    uuid primary key,
  email                 text not null,
  full_name             text not null default '',
  avatar_url            text,
  role                  public.user_role not null default 'dev',
  job_title             text,
  status                public.user_status not null default 'invited',
  approved_tasks_count  integer not null default 0 check (approved_tasks_count >= 0),
  first_try_streak      integer not null default 0 check (first_try_streak >= 0),
  invited_by            uuid,
  invited_at            timestamptz not null default now(),
  created_at            timestamptz not null default now(),
  constraint profiles_id_fkey foreign key (id) references auth.users (id) on delete cascade,
  constraint profiles_invited_by_fkey foreign key (invited_by) references public.profiles (id) on delete set null
);
create unique index if not exists profiles_email_key on public.profiles (lower(email));
create index if not exists profiles_role_idx on public.profiles (role);

create sequence if not exists public.task_number_seq;

create table if not exists public.tasks (
  id              uuid primary key default gen_random_uuid(),
  task_key        text not null unique,
  title           text not null check (char_length(title) between 1 and 200),
  description     text not null default '',
  status          public.task_status not null default 'todo',
  priority        public.task_priority not null default 'medium',
  category        text not null default 'OPS' check (category ~ '^[A-Z][A-Z0-9]{1,7}$'),
  tags            text[] not null default '{}',
  attachments     jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array'),
  assigned_to     uuid,
  created_by      uuid,
  due_date        timestamptz,
  revision_count  integer not null default 0 check (revision_count >= 0),
  completed_at    timestamptz,
  approved_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint tasks_assigned_to_fkey foreign key (assigned_to) references public.profiles (id) on delete set null,
  constraint tasks_created_by_fkey  foreign key (created_by)  references public.profiles (id) on delete set null
);
create index if not exists tasks_assigned_to_idx on public.tasks (assigned_to);
create index if not exists tasks_status_idx on public.tasks (status);
create index if not exists tasks_created_by_idx on public.tasks (created_by);

create table if not exists public.task_updates (
  id           uuid primary key default gen_random_uuid(),
  task_id      uuid not null,
  author_id    uuid,
  update_type  public.task_update_type not null default 'comment',
  content      text not null default '',
  attachments  jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array'),
  created_at   timestamptz not null default now(),
  constraint task_updates_task_id_fkey   foreign key (task_id)   references public.tasks (id)    on delete cascade,
  constraint task_updates_author_id_fkey foreign key (author_id) references public.profiles (id) on delete set null
);
create index if not exists task_updates_task_idx on public.task_updates (task_id, created_at);

create table if not exists public.badges (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique,
  name         text not null,
  description  text not null,
  icon         text not null,
  criteria     public.badge_criteria not null,
  threshold    integer not null check (threshold > 0),
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now()
);

create table if not exists public.user_badges (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null,
  badge_id    uuid not null,
  task_id     uuid,
  awarded_at  timestamptz not null default now(),
  constraint user_badges_user_id_fkey  foreign key (user_id)  references public.profiles (id) on delete cascade,
  constraint user_badges_badge_id_fkey foreign key (badge_id) references public.badges (id)   on delete cascade,
  constraint user_badges_task_id_fkey  foreign key (task_id)  references public.tasks (id)    on delete set null,
  constraint user_badges_user_badge_key unique (user_id, badge_id)
);

create table if not exists public.notifications (
  id            uuid primary key default gen_random_uuid(),
  recipient_id  uuid not null,
  actor_id      uuid,
  task_id       uuid,
  type          text not null,
  message       text not null,
  is_read       boolean not null default false,
  created_at    timestamptz not null default now(),
  constraint notifications_recipient_id_fkey foreign key (recipient_id) references public.profiles (id) on delete cascade,
  constraint notifications_actor_id_fkey     foreign key (actor_id)     references public.profiles (id) on delete set null,
  constraint notifications_task_id_fkey      foreign key (task_id)      references public.tasks (id)    on delete cascade
);
create index if not exists notifications_recipient_idx on public.notifications (recipient_id, is_read, created_at desc);

-- Immutable audit trail. Readable ONLY by super admins.
create table if not exists public.audit_log (
  id              bigint generated always as identity primary key,
  actor_id        uuid,
  event           text not null,
  task_id         uuid,
  target_user_id  uuid,
  details         jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  constraint audit_log_actor_id_fkey       foreign key (actor_id)       references public.profiles (id) on delete set null,
  constraint audit_log_task_id_fkey        foreign key (task_id)        references public.tasks (id)    on delete set null,
  constraint audit_log_target_user_id_fkey foreign key (target_user_id) references public.profiles (id) on delete set null
);
create index if not exists audit_log_created_idx on public.audit_log (created_at desc);

-- Performance indexes: every foreign key + the app's hot query paths.
create index if not exists profiles_role_status_idx      on public.profiles (role, status);
create index if not exists profiles_invited_by_idx       on public.profiles (invited_by);
create index if not exists tasks_assigned_status_idx     on public.tasks (assigned_to, status);
create index if not exists tasks_updated_at_idx          on public.tasks (updated_at desc);
create index if not exists tasks_in_review_idx           on public.tasks (completed_at) where status = 'in_review';
create index if not exists task_updates_task_type_idx    on public.task_updates (task_id, update_type, created_at desc);
create index if not exists task_updates_type_created_idx on public.task_updates (update_type, created_at desc);
create index if not exists task_updates_author_idx       on public.task_updates (author_id);
create index if not exists user_badges_badge_idx         on public.user_badges (badge_id);
create index if not exists user_badges_task_idx          on public.user_badges (task_id);
create index if not exists user_badges_awarded_idx       on public.user_badges (awarded_at desc);
create index if not exists notifications_actor_idx       on public.notifications (actor_id);
create index if not exists notifications_task_idx        on public.notifications (task_id);
create index if not exists audit_log_actor_idx           on public.audit_log (actor_id);
create index if not exists audit_log_task_idx            on public.audit_log (task_id);
create index if not exists audit_log_target_idx          on public.audit_log (target_user_id);

-- -----------------------------------------------------------------------------
-- 3. Seed badges
-- -----------------------------------------------------------------------------
insert into public.badges (slug, name, description, icon, criteria, threshold, sort_order) values
  ('first-delivery',         'First Delivery',         'First task approved by an admin.',                       'rocket_launch',     'approved_count',   1,  1),
  ('consistent-contributor', 'Consistent Contributor', '5 tasks approved.',                                     'trending_up',       'approved_count',   5,  2),
  ('sprint-machine',         'Sprint Machine',         '15 tasks approved.',                                    'bolt',              'approved_count',   15, 3),
  ('senior-finisher',        'Senior Finisher',        '30 tasks approved.',                                    'workspace_premium', 'approved_count',   30, 4),
  ('zero-revision-streak',   'Zero-Revision Streak',   '5 tasks in a row approved on the first submission.',    'verified',          'first_try_streak', 5,  5),
  ('speed-demon',            'Speed Demon',            'A task approved at least 24 hours before its due date.', 'speed',             'early_delivery',   24, 6)
on conflict (slug) do update set
  name = excluded.name, description = excluded.description, icon = excluded.icon,
  criteria = excluded.criteria, threshold = excluded.threshold, sort_order = excluded.sort_order;

-- -----------------------------------------------------------------------------
-- 4. Helper functions (security definer → no RLS recursion)
-- -----------------------------------------------------------------------------
create or replace function public.get_my_role()
returns public.user_role
language sql
stable
security definer
set search_path = public
as $$
  select p.role from public.profiles p
  where p.id = auth.uid() and p.status <> 'deactivated'
$$;

create or replace function public.get_role_of(p_user_id uuid)
returns public.user_role
language sql
stable
security definer
set search_path = public
as $$
  select p.role from public.profiles p where p.id = p_user_id
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.get_my_role() in ('admin', 'super_admin'), false)
$$;

create or replace function public.write_audit(p_event text, p_task_id uuid, p_target uuid, p_details jsonb)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.audit_log (actor_id, event, task_id, target_user_id, details)
  values (auth.uid(), p_event, p_task_id, p_target, coalesce(p_details, '{}'::jsonb));
$$;

create or replace function public.notify_user(p_recipient uuid, p_task_id uuid, p_type text, p_message text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_recipient is null or p_recipient = auth.uid() then
    return;
  end if;
  insert into public.notifications (recipient_id, actor_id, task_id, type, message)
  values (p_recipient, auth.uid(), p_task_id, p_type, p_message);
end $$;

-- Removed: the old "stealth" helper that hid super admins as actors.
drop function if exists public.visible_actor_id();

-- Notify the task creator; when the creator is absent, notify every active admin.
create or replace function public.notify_task_owners(p_task public.tasks, p_type text, p_message text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin record;
begin
  if p_task.created_by is not null and public.get_role_of(p_task.created_by) in ('admin', 'super_admin') then
    perform public.notify_user(p_task.created_by, p_task.id, p_type, p_message);
  else
    for v_admin in select id from public.profiles where role = 'admin' and status = 'active' loop
      perform public.notify_user(v_admin.id, p_task.id, p_type, p_message);
    end loop;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 5. Profile triggers
-- -----------------------------------------------------------------------------

-- New auth user → profile row. Role is NEVER taken from user metadata
-- (metadata is user-controlled); privileged roles are set by the server.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, job_title, role, status)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'job_title',
    'dev',
    'invited'
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Guard privileged profile columns. Users may edit their own name/avatar/title only.
create or replace function public.profiles_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- service role / SQL editor / internal trusted functions
  if auth.uid() is null or current_setting('app.trusted_write', true) = 'on' then
    return new;
  end if;

  -- Super admins manage every account, including other super admins, but can
  -- never demote or deactivate themselves (so at least one always remains).
  if public.get_my_role() = 'super_admin' then
    if new.id = auth.uid() and new.role <> 'super_admin' then
      raise exception 'You cannot demote yourself. Ask another super admin.';
    end if;
    if new.id = auth.uid() and new.status <> 'active' then
      raise exception 'You cannot deactivate yourself. Ask another super admin.';
    end if;
    return new;
  end if;

  if new.role is distinct from old.role
     or new.status is distinct from old.status
     or new.email is distinct from old.email
     or new.approved_tasks_count is distinct from old.approved_tasks_count
     or new.first_try_streak is distinct from old.first_try_streak
     or new.invited_by is distinct from old.invited_by
     or new.invited_at is distinct from old.invited_at then
    raise exception 'Not allowed to modify protected profile fields';
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard
  before update on public.profiles
  for each row execute function public.profiles_guard();

create or replace function public.profiles_audit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is distinct from old.status then
    perform public.write_audit(
      case new.status when 'active' then 'EVENT_AUTH_ACTIVATE' when 'deactivated' then 'EVENT_USER_DEACTIVATE' else 'EVENT_USER_STATUS' end,
      null, new.id, jsonb_build_object('from', old.status, 'to', new.status));
  end if;
  if new.role is distinct from old.role then
    perform public.write_audit('EVENT_ROLE_CHANGE', null, new.id, jsonb_build_object('from', old.role, 'to', new.role));
  end if;
  return new;
end $$;

drop trigger if exists profiles_audit on public.profiles;
create trigger profiles_audit
  after update on public.profiles
  for each row execute function public.profiles_audit();

-- -----------------------------------------------------------------------------
-- 6. Task triggers: keys, state machine, timestamps
-- -----------------------------------------------------------------------------
create or replace function public.tasks_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.category := upper(coalesce(nullif(trim(new.category), ''), 'OPS'));
  new.task_key := new.category || '-' || nextval('public.task_number_seq');

  if new.created_by is null and auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  if new.assigned_to is not null and public.get_role_of(new.assigned_to) is distinct from 'dev' then
    raise exception 'Tasks can only be assigned to developers';
  end if;

  -- every task starts clean; workflow fields only move through the state machine
  new.status := 'todo';
  new.revision_count := 0;
  new.completed_at := null;
  new.approved_at := null;
  new.created_at := now();
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists tasks_before_insert on public.tasks;
create trigger tasks_before_insert
  before insert on public.tasks
  for each row execute function public.tasks_before_insert();

create or replace function public.tasks_before_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.user_role := public.get_my_role();
  v_from public.task_status := old.status;
  v_to   public.task_status := new.status;
begin
  -- immutable columns
  new.id := old.id;
  new.task_key := old.task_key;
  if auth.uid() is not null then
    new.created_by := old.created_by; -- only trusted service-role maintenance may rewrite it
  end if;
  new.created_at := old.created_at;
  new.updated_at := now();

  if new.assigned_to is distinct from old.assigned_to
     and new.assigned_to is not null
     and public.get_role_of(new.assigned_to) is distinct from 'dev' then
    raise exception 'Tasks can only be assigned to developers';
  end if;

  if v_from is distinct from v_to then
    -- service role / SQL editor and the super admin may override any transition
    if auth.uid() is not null and v_role is distinct from 'super_admin' then
      if v_role = 'admin' then
        if not (v_from = 'in_review' and v_to in ('approved', 'changes_requested')) then
          raise exception 'Invalid admin transition % -> %', v_from, v_to;
        end if;
      elsif v_role = 'dev' then
        if not (
             (v_from = 'todo'              and v_to in ('in_progress', 'blocked', 'in_review'))
          or (v_from = 'in_progress'       and v_to in ('todo', 'blocked', 'in_review'))
          or (v_from = 'blocked'           and v_to in ('in_progress', 'todo'))
          or (v_from = 'changes_requested' and v_to in ('in_progress', 'blocked', 'in_review'))
        ) then
          raise exception 'Invalid developer transition % -> %', v_from, v_to;
        end if;
      else
        raise exception 'Not allowed';
      end if;
    end if;

    if v_to = 'in_review' then
      new.completed_at := now();
    end if;
    if v_to = 'changes_requested' then
      new.revision_count := old.revision_count + 1;
    end if;
    if v_to = 'approved' then
      new.approved_at := now();
    elsif v_from = 'approved' then
      new.approved_at := null;
    end if;
  end if;

  return new;
end $$;

drop trigger if exists tasks_before_update on public.tasks;
create trigger tasks_before_update
  before update on public.tasks
  for each row execute function public.tasks_before_update();

-- -----------------------------------------------------------------------------
-- 7. Gamification: counters, streaks, badges
-- -----------------------------------------------------------------------------
create or replace function public.award_badge(p_user uuid, p_slug text, p_task uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_badge public.badges;
  v_inserted uuid;
begin
  select * into v_badge from public.badges where slug = p_slug;
  if not found then return; end if;

  insert into public.user_badges (user_id, badge_id, task_id)
  values (p_user, v_badge.id, p_task)
  on conflict (user_id, badge_id) do nothing
  returning id into v_inserted;

  if v_inserted is not null then
    insert into public.notifications (recipient_id, actor_id, task_id, type, message)
    values (p_user, null, p_task, 'badge_awarded', 'You earned the "' || v_badge.name || '" badge!');
    perform public.write_audit('EVENT_BADGE_AWARD', p_task, p_user, jsonb_build_object('badge', v_badge.slug));
  end if;
end $$;

create or replace function public.tasks_after_approval()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
  v_badge record;
begin
  if new.assigned_to is null then
    return new;
  end if;

  perform set_config('app.trusted_write', 'on', true);

  -- Approval granted
  if new.status = 'approved' and old.status is distinct from 'approved' then
    update public.profiles
       set approved_tasks_count = approved_tasks_count + 1,
           first_try_streak = case when new.revision_count = 0 then first_try_streak + 1 else 0 end
     where id = new.assigned_to
    returning * into v_profile;

    for v_badge in
      select slug from public.badges
       where (criteria = 'approved_count'   and threshold <= v_profile.approved_tasks_count)
          or (criteria = 'first_try_streak' and threshold <= v_profile.first_try_streak)
          or (criteria = 'early_delivery'   and new.due_date is not null
                                            and new.approved_at <= new.due_date - make_interval(hours => threshold))
    loop
      perform public.award_badge(new.assigned_to, v_badge.slug, new.id);
    end loop;

  -- Approval revoked (super admin override): roll the counter back, keep earned badges
  elsif old.status = 'approved' and new.status is distinct from 'approved' then
    update public.profiles
       set approved_tasks_count = greatest(approved_tasks_count - 1, 0)
     where id = old.assigned_to;
  end if;

  perform set_config('app.trusted_write', 'off', true);
  return new;
end $$;

drop trigger if exists tasks_after_approval on public.tasks;
create trigger tasks_after_approval
  after update of status on public.tasks
  for each row execute function public.tasks_after_approval();

-- -----------------------------------------------------------------------------
-- 8. Task notifications + audit
-- -----------------------------------------------------------------------------
create or replace function public.tasks_after_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform public.write_audit('EVENT_TASK_CREATE', new.id, new.assigned_to, jsonb_build_object('key', new.task_key, 'title', new.title));
    perform public.notify_user(new.assigned_to, new.id, 'task_assigned', 'New task assigned: ' || new.task_key || ' — ' || new.title);
    return new;
  end if;

  if new.assigned_to is distinct from old.assigned_to then
    perform public.write_audit('EVENT_TASK_REASSIGN', new.id, new.assigned_to, jsonb_build_object('from', old.assigned_to, 'to', new.assigned_to));
    perform public.notify_user(new.assigned_to, new.id, 'task_assigned', 'Task assigned to you: ' || new.task_key || ' — ' || new.title);
    perform public.notify_user(old.assigned_to, new.id, 'task_unassigned', 'Task reassigned away from you: ' || new.task_key);
  end if;

  if new.status is distinct from old.status then
    perform public.write_audit(
      case new.status
        when 'in_review' then 'EVENT_PROOF_SUBMIT'
        when 'approved' then 'EVENT_REVIEW_APPROVE'
        when 'changes_requested' then 'EVENT_REVIEW_RETURN'
        when 'blocked' then 'EVENT_TASK_BLOCKED'
        else 'EVENT_STATUS_CHANGE'
      end,
      new.id, new.assigned_to, jsonb_build_object('key', new.task_key, 'from', old.status, 'to', new.status));

    case new.status
      when 'blocked' then
        perform public.notify_task_owners(new, 'task_blocked', new.task_key || ' is blocked — ' || new.title);
      when 'in_review' then
        perform public.notify_task_owners(new, 'task_submitted', new.task_key || ' submitted for review — ' || new.title);
      when 'changes_requested' then
        perform public.notify_user(new.assigned_to, new.id, 'changes_requested', 'Changes requested on ' || new.task_key || ' — ' || new.title);
      when 'approved' then
        perform public.notify_user(new.assigned_to, new.id, 'task_approved', new.task_key || ' approved — great work!');
      else
        null;
    end case;
  end if;

  if new.due_date is distinct from old.due_date and new.status <> 'approved' then
    perform public.notify_user(new.assigned_to, new.id, 'due_date_changed', 'Due date updated on ' || new.task_key);
  end if;

  return new;
end $$;

drop trigger if exists tasks_after_write on public.tasks;
create trigger tasks_after_write
  after insert or update on public.tasks
  for each row execute function public.tasks_after_write();

create or replace function public.tasks_after_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.write_audit('EVENT_TASK_DELETE', null, old.assigned_to, jsonb_build_object('key', old.task_key, 'title', old.title));
  return old;
end $$;

drop trigger if exists tasks_after_delete on public.tasks;
create trigger tasks_after_delete
  after delete on public.tasks
  for each row execute function public.tasks_after_delete();

-- task_updates: server timestamp, notify the other side of the thread
create or replace function public.task_updates_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.created_at := now();
  return new;
end $$;

drop trigger if exists task_updates_before_insert on public.task_updates;
create trigger task_updates_before_insert
  before insert on public.task_updates
  for each row execute function public.task_updates_before_insert();

create or replace function public.task_updates_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task public.tasks;
begin
  if new.update_type not in ('comment', 'progress_log') then
    return new;
  end if;
  select * into v_task from public.tasks where id = new.task_id;
  if not found then return new; end if;

  if auth.uid() is not distinct from v_task.assigned_to then
    perform public.notify_task_owners(v_task, 'task_comment', 'New update on ' || v_task.task_key || ' — ' || left(new.content, 120));
  else
    perform public.notify_user(v_task.assigned_to, v_task.id, 'task_comment', 'New comment on ' || v_task.task_key || ' — ' || left(new.content, 120));
  end if;
  perform public.write_audit('EVENT_TASK_NOTE', v_task.id, v_task.assigned_to, jsonb_build_object('key', v_task.task_key, 'type', new.update_type));
  return new;
end $$;

drop trigger if exists task_updates_after_insert on public.task_updates;
create trigger task_updates_after_insert
  after insert on public.task_updates
  for each row execute function public.task_updates_after_insert();

-- -----------------------------------------------------------------------------
-- 9. Workflow RPCs (the only way devs change task state)
-- -----------------------------------------------------------------------------

-- Developer status change (todo / in_progress / blocked). Blocked requires a note.
create or replace function public.dev_set_task_status(p_task_id uuid, p_status public.task_status, p_note text default null)
returns public.tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task public.tasks;
  v_role public.user_role := public.get_my_role();
begin
  if v_role is null then raise exception 'Not authenticated'; end if;

  select * into v_task from public.tasks where id = p_task_id for update;
  if not found then raise exception 'Task not found'; end if;

  if v_role = 'dev' and v_task.assigned_to is distinct from auth.uid() then
    raise exception 'Task is not assigned to you';
  end if;
  if p_status not in ('todo', 'in_progress', 'blocked') then
    raise exception 'Use submit_task_for_review or review_task for this transition';
  end if;
  if p_status = 'blocked' and coalesce(trim(p_note), '') = '' then
    raise exception 'A blocker note is required';
  end if;
  if v_task.status = p_status then
    return v_task;
  end if;

  update public.tasks set status = p_status where id = p_task_id returning * into v_task;

  insert into public.task_updates (task_id, author_id, update_type, content)
  values (
    p_task_id, auth.uid(), 'status_change',
    'Status changed to ' || replace(p_status::text, '_', ' ')
      || case when coalesce(trim(p_note), '') <> '' then E'\n\n' || trim(p_note) else '' end
  );
  return v_task;
end $$;

-- Developer marks the task complete → in_review with completion notes / proof.
create or replace function public.submit_task_for_review(p_task_id uuid, p_content text, p_attachments jsonb default '[]'::jsonb)
returns public.tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task public.tasks;
  v_role public.user_role := public.get_my_role();
begin
  if v_role is null then raise exception 'Not authenticated'; end if;
  if coalesce(trim(p_content), '') = '' then raise exception 'Completion notes are required'; end if;
  if jsonb_typeof(coalesce(p_attachments, '[]'::jsonb)) <> 'array' then raise exception 'Invalid attachments'; end if;

  select * into v_task from public.tasks where id = p_task_id for update;
  if not found then raise exception 'Task not found'; end if;
  if v_role = 'dev' and v_task.assigned_to is distinct from auth.uid() then
    raise exception 'Task is not assigned to you';
  end if;
  if v_task.status not in ('todo', 'in_progress', 'changes_requested') then
    raise exception 'Task cannot be submitted from status %', v_task.status;
  end if;

  update public.tasks set status = 'in_review' where id = p_task_id returning * into v_task;

  insert into public.task_updates (task_id, author_id, update_type, content, attachments)
  values (p_task_id, auth.uid(), 'submission', trim(p_content), coalesce(p_attachments, '[]'::jsonb));
  return v_task;
end $$;

-- Admin review decision: 'approve' or 'request_changes' (note required, optional
-- new due date and optional reassignment to another developer).
create or replace function public.review_task(
  p_task_id uuid,
  p_decision text,
  p_note text default null,
  p_due_date timestamptz default null,
  p_reassign_to uuid default null
)
returns public.tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task public.tasks;
  v_role public.user_role := public.get_my_role();
begin
  if v_role is null or v_role not in ('admin', 'super_admin') then
    raise exception 'Only admins can review tasks';
  end if;

  select * into v_task from public.tasks where id = p_task_id for update;
  if not found then raise exception 'Task not found'; end if;
  if v_role = 'admin' and v_task.status <> 'in_review' then
    raise exception 'Only tasks in review can be reviewed';
  end if;

  if p_decision = 'approve' then
    if v_task.status = 'approved' then return v_task; end if;
    update public.tasks set status = 'approved' where id = p_task_id returning * into v_task;
    insert into public.task_updates (task_id, author_id, update_type, content)
    values (p_task_id, auth.uid(), 'approval', coalesce(nullif(trim(p_note), ''), 'Approved.'));

  elsif p_decision = 'request_changes' then
    if coalesce(trim(p_note), '') = '' then raise exception 'Change notes are required'; end if;
    if p_reassign_to is not null and public.get_role_of(p_reassign_to) is distinct from 'dev' then
      raise exception 'Tasks can only be assigned to developers';
    end if;
    update public.tasks
       set status = 'changes_requested',
           due_date = coalesce(p_due_date, due_date),
           assigned_to = coalesce(p_reassign_to, assigned_to)
     where id = p_task_id
    returning * into v_task;
    insert into public.task_updates (task_id, author_id, update_type, content)
    values (p_task_id, auth.uid(), 'revision_request', trim(p_note));
  else
    raise exception 'Unknown decision %', p_decision;
  end if;

  return v_task;
end $$;

-- Invited user activates their own profile after setting a password.
create or replace function public.activate_my_profile()
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  perform set_config('app.trusted_write', 'on', true);
  update public.profiles set status = 'active'
   where id = auth.uid() and status = 'invited'
  returning * into v_profile;
  perform set_config('app.trusted_write', 'off', true);
  if v_profile.id is null then
    select * into v_profile from public.profiles where id = auth.uid();
  end if;
  return v_profile;
end $$;

revoke execute on function public.write_audit(text, uuid, uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.notify_user(uuid, uuid, text, text) from public, anon, authenticated;
revoke execute on function public.notify_task_owners(public.tasks, text, text) from public, anon, authenticated;
revoke execute on function public.award_badge(uuid, text, uuid) from public, anon, authenticated;
revoke execute on function public.get_role_of(uuid) from public, anon, authenticated;
revoke execute on function public.dev_set_task_status(uuid, public.task_status, text) from public, anon;
revoke execute on function public.submit_task_for_review(uuid, text, jsonb) from public, anon;
revoke execute on function public.review_task(uuid, text, text, timestamptz, uuid) from public, anon;
revoke execute on function public.activate_my_profile() from public, anon;
grant execute on function public.dev_set_task_status(uuid, public.task_status, text) to authenticated;
grant execute on function public.submit_task_for_review(uuid, text, jsonb) to authenticated;
grant execute on function public.review_task(uuid, text, text, timestamptz, uuid) to authenticated;
grant execute on function public.activate_my_profile() to authenticated;
grant execute on function public.get_my_role() to authenticated;
grant execute on function public.is_staff() to authenticated;

-- -----------------------------------------------------------------------------
-- 10. Row-Level Security
--     auth.uid() / role helpers are wrapped in (select ...) so Postgres evaluates
--     them once per query instead of once per row (Supabase RLS perf guidance).
-- -----------------------------------------------------------------------------
alter table public.profiles      enable row level security;
alter table public.tasks         enable row level security;
alter table public.task_updates  enable row level security;
alter table public.badges        enable row level security;
alter table public.user_badges   enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_log     enable row level security;

-- Explicit table privileges. Newer Supabase projects no longer grant these by
-- default; RLS policies below still decide which ROWS each user can touch.
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on all tables in schema public from anon;

-- profiles ------------------------------------------------------------------
drop policy if exists "profiles: read visible" on public.profiles;
create policy "profiles: read visible" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.get_my_role()) is not null);

drop policy if exists "profiles: update own or super" on public.profiles;
create policy "profiles: update own or super" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) or (select public.get_my_role()) = 'super_admin')
  with check (id = (select auth.uid()) or (select public.get_my_role()) = 'super_admin');

-- tasks ---------------------------------------------------------------------
drop policy if exists "tasks: read" on public.tasks;
create policy "tasks: read" on public.tasks
  for select to authenticated
  using ((select public.is_staff()) or ((select public.get_my_role()) = 'dev' and assigned_to = (select auth.uid())));

drop policy if exists "tasks: staff insert" on public.tasks;
create policy "tasks: staff insert" on public.tasks
  for insert to authenticated
  with check ((select public.is_staff()));

drop policy if exists "tasks: staff update" on public.tasks;
create policy "tasks: staff update" on public.tasks
  for update to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

drop policy if exists "tasks: staff delete" on public.tasks;
create policy "tasks: staff delete" on public.tasks
  for delete to authenticated
  using ((select public.is_staff()));

-- task_updates --------------------------------------------------------------
drop policy if exists "task_updates: read when task visible" on public.task_updates;
create policy "task_updates: read when task visible" on public.task_updates
  for select to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_id));

drop policy if exists "task_updates: insert notes" on public.task_updates;
create policy "task_updates: insert notes" on public.task_updates
  for insert to authenticated
  with check (
    update_type in ('comment', 'progress_log')
    and exists (select 1 from public.tasks t where t.id = task_id)
    and author_id = (select auth.uid())
  );

-- badges --------------------------------------------------------------------
drop policy if exists "badges: read" on public.badges;
create policy "badges: read" on public.badges
  for select to authenticated using (true);

-- user_badges ---------------------------------------------------------------
drop policy if exists "user_badges: read visible users" on public.user_badges;
create policy "user_badges: read visible users" on public.user_badges
  for select to authenticated
  using (exists (select 1 from public.profiles p where p.id = user_id));

-- notifications -------------------------------------------------------------
drop policy if exists "notifications: read own" on public.notifications;
create policy "notifications: read own" on public.notifications
  for select to authenticated using (recipient_id = (select auth.uid()));

drop policy if exists "notifications: update own" on public.notifications;
create policy "notifications: update own" on public.notifications
  for update to authenticated
  using (recipient_id = (select auth.uid())) with check (recipient_id = (select auth.uid()));

drop policy if exists "notifications: delete own" on public.notifications;
create policy "notifications: delete own" on public.notifications
  for delete to authenticated using (recipient_id = (select auth.uid()));

-- audit_log: super admin only, append-only -----------------------------------
drop policy if exists "audit_log: super read" on public.audit_log;
create policy "audit_log: super read" on public.audit_log
  for select to authenticated using ((select public.get_my_role()) = 'super_admin');

revoke insert, update, delete on public.audit_log from anon, authenticated;
revoke insert, delete on public.profiles from anon, authenticated;
revoke insert, update, delete on public.badges from anon, authenticated;
revoke insert, update, delete on public.user_badges from anon, authenticated;
revoke insert on public.notifications from anon, authenticated;

-- Notifications: users may only flip is_read
revoke update on public.notifications from authenticated;
grant update (is_read) on public.notifications to authenticated;

-- -----------------------------------------------------------------------------
-- 11. Storage: private bucket for attachments / proof-of-work
--     Object path convention: <task_id>/<random>-<filename>
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('task-attachments', 'task-attachments', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

drop policy if exists "task-attachments: read when task visible" on storage.objects;
create policy "task-attachments: read when task visible" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'task-attachments'
    and exists (select 1 from public.tasks t where t.id::text = (storage.foldername(name))[1])
  );

drop policy if exists "task-attachments: upload when task visible" on storage.objects;
create policy "task-attachments: upload when task visible" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'task-attachments'
    and exists (select 1 from public.tasks t where t.id::text = (storage.foldername(name))[1])
  );

drop policy if exists "task-attachments: staff delete" on storage.objects;
create policy "task-attachments: staff delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'task-attachments' and (select public.is_staff()));

-- -----------------------------------------------------------------------------
-- 12. Realtime
-- -----------------------------------------------------------------------------
alter table public.tasks         replica identity full;
alter table public.task_updates  replica identity full;
alter table public.notifications replica identity full;
alter table public.user_badges   replica identity full;
alter table public.profiles      replica identity full;

do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array['tasks', 'task_updates', 'notifications', 'user_badges', 'profiles'] loop
    if not exists (
      select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 13. Profile photos, email notifications, task checklists (Dec 2026)
--     Same as supabase/migrations/20261210_profiles_email_checklist.sql
-- -----------------------------------------------------------------------------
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

-- =============================================================================
--  Done. Next: Authentication → Sign In / Providers → disable "Allow new users to
--  sign up", then run `npm run seed:super-admin` (see README.md).
-- =============================================================================
