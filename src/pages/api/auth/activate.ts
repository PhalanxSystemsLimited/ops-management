import type { APIRoute } from 'astro';
import { fail, isResponse, json, parseBody } from '../../../lib/api';
import { ROLE_HOME } from '../../../lib/types';
import { activateSchema } from '../../../lib/validation';

/** Sets the password for an invited (or recovering) user and activates their profile. */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user || !locals.profile) return fail('Your invite session has expired. Open the link from your email again.', 401);
  if (locals.profile.status === 'deactivated') return fail('Account deactivated', 403);

  const body = await parseBody(request, activateSchema);
  if (isResponse(body)) return body;

  const { error: pwError } = await locals.supabase.auth.updateUser({ password: body.password });
  if (pwError && !/different from the old password/i.test(pwError.message)) {
    return fail(pwError.message, 400);
  }

  if (body.full_name && body.full_name !== locals.profile.full_name) {
    await locals.supabase.from('profiles').update({ full_name: body.full_name }).eq('id', locals.profile.id);
  }

  const { data: profile, error } = await locals.supabase.rpc('activate_my_profile');
  if (error || !profile) return fail(error?.message ?? 'Activation failed', 400);

  return json({ redirect: ROLE_HOME[profile.role] });
};
