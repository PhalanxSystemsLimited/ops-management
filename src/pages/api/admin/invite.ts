import type { APIRoute } from 'astro';
import { fail, isResponse, json, parseBody, requireRole } from '../../../lib/api';
import { siteUrl } from '../../../lib/site';
import { createSupabaseAdminClient } from '../../../lib/supabase/admin';
import { inviteSchema } from '../../../lib/validation';

/**
 * Invite a teammate by email. Public sign-up is disabled, so this is the only way
 * new accounts are created (besides the super-admin seed script).
 *
 * Calling it again for someone still `invited` re-sends the invite and restarts
 * `invited_at` (the "Invite again" button uses this).
 *
 * If Supabase cannot deliver the email (e.g. SMTP misconfigured), the invite is
 * still created and a one-time invite link is returned so the admin can share it
 * directly. The link opens /auth/accept-invite, where the user sets a password.
 */
export const POST: APIRoute = async ({ request, locals }) => {
  const caller = requireRole(locals, ['admin', 'super_admin']);
  if (isResponse(caller)) return caller;

  const body = await parseBody(request, inviteSchema);
  if (isResponse(body)) return body;
  if (body.role === 'super_admin' && caller.role !== 'super_admin') {
    return fail('Only a super admin can invite another super admin', 403);
  }

  const email = body.email.toLowerCase();
  const admin = createSupabaseAdminClient();
  const base = siteUrl(request);
  const metadata = { full_name: body.full_name, job_title: body.job_title };

  const { data: existing, error: lookupError } = await admin
    .from('profiles')
    .select('id, status, role')
    .ilike('email', email)
    .maybeSingle();
  if (lookupError) return fail(lookupError.message, 500);
  if (existing && existing.status !== 'invited') {
    return fail('An account with this email already exists.', 409);
  }

  let userId: string | null = null;
  let inviteLink: string | null = null;
  let emailError: string | null = null;

  // Always try the invite email first. Supabase re-sends it for an existing user
  // who never confirmed; it refuses for one who already confirmed (e.g. opened
  // the link but never finished), and then we fall back to a one-time link.
  const { data: sent, error: sendError } = await admin.auth.admin.inviteUserByEmail(email, {
    data: metadata,
    redirectTo: `${base}/auth/accept-invite`,
  });
  if (!sendError && sent.user) {
    userId = sent.user.id;
  } else {
    emailError = sendError?.message ?? 'Unknown email error';
  }

  if (!userId) {
    // Email failed: create the invite without sending an email.
    const { data, error } = await admin.auth.admin.generateLink({
      type: existing ? 'magiclink' : 'invite',
      email,
      options: { data: metadata, redirectTo: `${base}/auth/accept-invite` },
    });
    if (error || !data.user) {
      return fail(`Could not create the invite: ${error?.message ?? emailError ?? 'unknown error'}`, 400);
    }
    userId = data.user.id;
    const { hashed_token, verification_type } = data.properties;
    inviteLink = `${base}/auth/accept-invite?token_hash=${encodeURIComponent(hashed_token)}&type=${verification_type}`;
  }

  const { data: profile, error: upsertError } = await admin
    .from('profiles')
    .upsert(
      {
        id: userId,
        email,
        full_name: body.full_name,
        job_title: body.job_title || null,
        role: body.role,
        status: 'invited',
        invited_by: caller.id,
        invited_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    )
    .select('*')
    .single();
  if (upsertError) return fail(upsertError.message, 500);

  await admin.from('audit_log').insert({
    actor_id: caller.id,
    event: existing ? 'EVENT_USER_REINVITE' : 'EVENT_USER_INVITE',
    target_user_id: userId,
    details: { email, role: body.role, delivery: inviteLink ? 'link' : 'email' },
  });

  return json(
    {
      profile,
      emailSent: !inviteLink,
      inviteLink,
      emailError: inviteLink ? emailError : null,
    },
    existing ? 200 : 201,
  );
};
