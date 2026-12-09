#!/usr/bin/env node
/**
 * Provision (or promote) the first Super Admin. Further super admins can be
 * promoted from the Super Admin dashboard.
 *
 *   npm run seed:super-admin
 *
 * Reads from .env:
 *   PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPER_ADMIN_EMAIL
 *   SUPER_ADMIN_PASSWORD (optional) – create the account with this password
 *                                     instead of emailing an invite link
 *   SUPER_ADMIN_NAME     (optional) – display name (default "Super Admin")
 *   PUBLIC_SITE_URL      (optional) – base URL for the invite link
 *
 * Safe to re-run: it never creates duplicates and only ever elevates the
 * configured email.
 */
import { createClient } from '@supabase/supabase-js';

const url = process.env.PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.SUPER_ADMIN_PASSWORD?.trim() || '';
const fullName = process.env.SUPER_ADMIN_NAME?.trim() || 'Super Admin';
const siteUrl = (process.env.PUBLIC_SITE_URL?.trim() || 'http://localhost:4321').replace(/\/+$/, '');

function die(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

if (!url || !serviceKey) die('PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env');
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) die('SUPER_ADMIN_EMAIL must be a valid email in .env');
if (password && (password.length < 12 || !/[A-Z]/.test(password) || !/\d/.test(password) || !/[^A-Za-z0-9]/.test(password))) {
  die('SUPER_ADMIN_PASSWORD must be 12+ characters with an uppercase letter, a digit and a symbol');
}

const supabase = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

async function findUserByEmail(target) {
  for (let page = 1; page < 1000; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) die(`Could not list users: ${error.message}`);
    const hit = data.users.find((u) => u.email?.toLowerCase() === target);
    if (hit) return hit;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function main() {
  console.log(`→ Provisioning super admin for ${email}`);

  let user = await findUserByEmail(email);
  let activated = false;

  if (!user) {
    if (password) {
      const { data, error } = await supabase.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });
      if (error) die(`Could not create user: ${error.message}`);
      user = data.user;
      activated = true;
      console.log('  ✓ Auth user created with the provided password');
    } else {
      const { data, error } = await supabase.auth.admin.inviteUserByEmail(email, {
        data: { full_name: fullName },
        redirectTo: `${siteUrl}/auth/accept-invite`,
      });
      if (error) die(`Could not send invite: ${error.message}`);
      user = data.user;
      console.log(`  ✓ Invite email sent (link opens ${siteUrl}/auth/accept-invite)`);
    }
  } else {
    console.log('  • Auth user already exists — promoting');
    if (password) {
      const { error } = await supabase.auth.admin.updateUserById(user.id, { password, email_confirm: true });
      if (error) die(`Could not set password: ${error.message}`);
      activated = true;
      console.log('  ✓ Password updated');
    } else if (user.email_confirmed_at && user.last_sign_in_at) {
      activated = true;
    }
  }

  const { data: existing } = await supabase.from('profiles').select('status, full_name').eq('id', user.id).maybeSingle();
  if (existing?.status === 'active') activated = true;

  // Tasks can only be assigned to developers.
  const { count } = await supabase
    .from('tasks')
    .select('id', { count: 'exact', head: true })
    .eq('assigned_to', user.id)
    .neq('status', 'approved');
  if (count) die(`This account has ${count} open task(s) assigned. Reassign them before promoting.`);

  const { error: upsertError } = await supabase.from('profiles').upsert(
    {
      id: user.id,
      email,
      full_name: existing?.full_name || fullName,
      role: 'super_admin',
      status: activated ? 'active' : 'invited',
      job_title: null,
      invited_by: null,
    },
    { onConflict: 'id' },
  );
  if (upsertError) die(`Could not write profile: ${upsertError.message}`);

  console.log(`  ✓ Profile set to role=super_admin, status=${activated ? 'active' : 'invited'}`);
  console.log(
    activated
      ? `\nDone. Sign in at ${siteUrl}/login — you will land on /super/dashboard.\n`
      : `\nDone. Open the invite email, set a password, and you will land on /super/dashboard.\n`,
  );
}

main().catch((err) => die(err instanceof Error ? err.message : String(err)));
