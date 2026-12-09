import type { APIRoute } from 'astro';
import { fail, isResponse, json, parseBody, requireRole } from '../../../lib/api';
import { siteUrl } from '../../../lib/site';
import { createSupabaseAdminClient } from '../../../lib/supabase/admin';
import { inviteSchema } from '../../../lib/validation';

/**
 * Invite a developer or admin by email. Public sign-up is disabled, so this is
 * the only way new accounts are created (besides the super-admin seed script).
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

  const { data: existing, error: lookupError } = await admin
    .from('profiles')
    .select('id, status, role')
    .ilike('email', email)
    .maybeSingle();
  if (lookupError) return fail(lookupError.message, 500);

  if (existing && existing.status !== 'invited') {
    return fail('An account with this email already exists.', 409);
  }

  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { full_name: body.full_name, job_title: body.job_title },
    redirectTo: `${siteUrl(request)}/auth/accept-invite`,
  });

  if (inviteError || !invited.user) {
    const resent = existing && /already|registered|exists/i.test(inviteError?.message ?? '');
    return fail(
      resent
        ? 'This person was already invited and the invite could not be re-sent yet. Try again in a minute.'
        : (inviteError?.message ?? 'Invite failed'),
      resent ? 429 : 400,
    );
  }

  const userId = invited.user.id;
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
    details: { email, role: body.role },
  });

  return json({ profile }, existing ? 200 : 201);
};
