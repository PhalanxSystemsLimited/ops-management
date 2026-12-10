-- =============================================================================
--  Dec 2026: track when an invite was last sent, so admins can "Invite again"
--  after it has been pending for a while.
--  Safe to run more than once. Run it in Supabase → SQL Editor → New query.
--  (Also included in supabase/schema.sql for fresh installs.)
-- =============================================================================

alter table public.profiles add column if not exists invited_at timestamptz;
update public.profiles set invited_at = created_at where invited_at is null;
alter table public.profiles alter column invited_at set default now();
alter table public.profiles alter column invited_at set not null;

-- Only trusted code (the invite API) may change invited_at.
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
