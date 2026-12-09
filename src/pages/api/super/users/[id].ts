import type { APIRoute } from 'astro';
import { fail, isResponse, json, parseBody, requireRole } from '../../../../lib/api';
import type { Database } from '../../../../lib/database.types';
import { createSupabaseAdminClient } from '../../../../lib/supabase/admin';
import { superUserSchema } from '../../../../lib/validation';

/**
 * Super admin user management: change role (including promoting to / demoting
 * from super admin), deactivate / reactivate, edit details. A super admin can
 * manage other super admins but never their own account, so one always remains.
 */
export const PATCH: APIRoute = async ({ params, request, locals }) => {
  const caller = requireRole(locals, ['super_admin']);
  if (isResponse(caller)) return caller;
  const id = params.id;
  if (!id) return fail('Missing user id', 400);
  if (id === caller.id) return fail('You cannot change your own role or access. Ask another super admin.', 400);

  const body = await parseBody(request, superUserSchema);
  if (isResponse(body)) return body;

  const admin = createSupabaseAdminClient();
  const { data: target } = await admin.from('profiles').select('*').eq('id', id).maybeSingle();
  if (!target) return fail('User not found', 404);

  if (body.status === 'active' && target.status === 'invited') {
    return fail('Invited users activate themselves by accepting their invite', 400);
  }

  const patch: Database['public']['Tables']['profiles']['Update'] = {};
  if (body.role !== undefined) patch.role = body.role;
  if (body.status !== undefined) patch.status = body.status;
  if (body.full_name !== undefined) patch.full_name = body.full_name;
  if (body.job_title !== undefined) patch.job_title = body.job_title || null;

  if (body.role && body.role !== 'dev' && target.role === 'dev') {
    const { count } = await admin
      .from('tasks')
      .select('id', { count: 'exact', head: true })
      .eq('assigned_to', id)
      .neq('status', 'approved');
    if (count) return fail(`Reassign this developer's ${count} open task(s) before promoting them`, 409);
  }

  if (body.status && body.status !== target.status) {
    const { error: banError } = await admin.auth.admin.updateUserById(id, {
      ban_duration: body.status === 'deactivated' ? '876000h' : 'none',
    });
    if (banError) return fail(banError.message, 500);
  }

  const { data: profile, error } = await admin.from('profiles').update(patch).eq('id', id).select('*').single();
  if (error) return fail(error.message, 400);

  await admin.from('audit_log').insert({
    actor_id: caller.id,
    event: 'EVENT_SUPER_USER_EDIT',
    target_user_id: id,
    details: patch,
  });

  return json({ profile });
};
