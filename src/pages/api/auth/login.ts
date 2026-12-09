import type { APIRoute } from 'astro';
import { fail, isResponse, json, parseBody } from '../../../lib/api';
import { ROLE_HOME } from '../../../lib/types';
import { loginSchema } from '../../../lib/validation';

export const POST: APIRoute = async ({ request, locals }) => {
  const body = await parseBody(request, loginSchema);
  if (isResponse(body)) return body;

  const { data, error } = await locals.supabase.auth.signInWithPassword({
    email: body.email.toLowerCase(),
    password: body.password,
  });
  if (error || !data.user) {
    return fail('Invalid email or password, or your account has not been activated yet.', 401);
  }

  const { data: profile } = await locals.supabase.from('profiles').select('role, status').eq('id', data.user.id).maybeSingle();

  if (!profile || profile.status === 'deactivated') {
    await locals.supabase.auth.signOut();
    return fail('This account does not have workspace access. Contact your administrator.', 403);
  }
  if (profile.status === 'invited') {
    return json({ redirect: '/auth/accept-invite' });
  }

  const nextParam = new URL(request.url).searchParams.get('next');
  const safeNext = nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : null;
  return json({ redirect: safeNext ?? ROLE_HOME[profile.role] });
};
