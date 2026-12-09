import type { APIRoute } from 'astro';
import { PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { fail, isResponse, json, parseBody, requireRole } from '../../lib/api';
import type { Database } from '../../lib/database.types';
import { meSchema } from '../../lib/validation';

const AVATAR_PREFIX = `${PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/`;

/** Storage path of an avatar URL if it lives in this user's folder, else null. */
function ownAvatarPath(url: string | null | undefined, userId: string): string | null {
  if (!url || !url.startsWith(AVATAR_PREFIX)) return null;
  const path = decodeURIComponent(url.slice(AVATAR_PREFIX.length).split('?')[0] ?? '');
  return path.startsWith(`${userId}/`) && !path.includes('..') ? path : null;
}

/** Update your own name, job title, profile photo and email preference. */
export const PATCH: APIRoute = async ({ request, locals }) => {
  const caller = requireRole(locals);
  if (isResponse(caller)) return caller;

  const body = await parseBody(request, meSchema);
  if (isResponse(body)) return body;

  if (body.avatar_url && !ownAvatarPath(body.avatar_url, caller.id)) {
    return fail('Profile photos must be uploaded through the app', 400);
  }

  const patch: Database['public']['Tables']['profiles']['Update'] = {};
  if (body.full_name !== undefined) patch.full_name = body.full_name;
  if (body.job_title !== undefined) patch.job_title = body.job_title || null;
  if (body.avatar_url !== undefined) patch.avatar_url = body.avatar_url;
  if (body.email_notifications !== undefined) patch.email_notifications = body.email_notifications;

  const { data: profile, error } = await locals.supabase.from('profiles').update(patch).eq('id', caller.id).select('*').single();
  if (error) {
    if (/email_notifications/.test(error.message)) {
      return fail('Email preferences are not set up yet. Run the latest database migration in Supabase.', 400);
    }
    return fail(error.message, 400);
  }

  // Remove the previous photo (best effort) when it was replaced or removed.
  const oldPath = ownAvatarPath(caller.avatar_url, caller.id);
  if (body.avatar_url !== undefined && oldPath && oldPath !== ownAvatarPath(body.avatar_url, caller.id)) {
    await locals.supabase.storage.from('avatars').remove([oldPath]);
  }

  return json({ profile });
};
