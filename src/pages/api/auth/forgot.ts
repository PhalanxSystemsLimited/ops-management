import type { APIRoute } from 'astro';
import { isResponse, json, parseBody } from '../../../lib/api';
import { siteUrl } from '../../../lib/site';
import { forgotSchema } from '../../../lib/validation';

export const POST: APIRoute = async ({ request, locals }) => {
  const body = await parseBody(request, forgotSchema);
  if (isResponse(body)) return body;

  // Always answer the same way so the endpoint cannot be used to probe accounts.
  await locals.supabase.auth.resetPasswordForEmail(body.email.toLowerCase(), {
    redirectTo: `${siteUrl(request)}/auth/accept-invite?mode=reset`,
  });
  return json({ ok: true });
};
