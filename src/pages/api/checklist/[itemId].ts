import type { APIRoute } from 'astro';
import { dbFail, fail, isResponse, json, parseBody, requireRole } from '../../../lib/api';
import { checklistUpdateSchema } from '../../../lib/validation';

/**
 * Tick / untick (the assignee or staff) or rename (staff) a checklist item.
 * RLS and the task_checklist_items_guard trigger enforce who may change what.
 */
export const PATCH: APIRoute = async ({ params, request, locals }) => {
  const caller = requireRole(locals);
  if (isResponse(caller)) return caller;
  const itemId = params.itemId;
  if (!itemId) return fail('Missing item id', 400);

  const body = await parseBody(request, checklistUpdateSchema);
  if (isResponse(body)) return body;
  if (body.title !== undefined && caller.role === 'dev') return fail('Only admins can rename checklist items', 403);

  const patch: { is_done?: boolean; title?: string } = {};
  if (body.is_done !== undefined) patch.is_done = body.is_done;
  if (body.title !== undefined) patch.title = body.title;

  const { data, error } = await locals.supabase.from('task_checklist_items').update(patch).eq('id', itemId).select('*').maybeSingle();
  if (error) return dbFail(error);
  if (!data) return fail('Not allowed', 403);
  return json({ item: data });
};

/** Remove a checklist item (admins / super admins). */
export const DELETE: APIRoute = async ({ params, locals }) => {
  const caller = requireRole(locals, ['admin', 'super_admin']);
  if (isResponse(caller)) return caller;
  const itemId = params.itemId;
  if (!itemId) return fail('Missing item id', 400);

  const { error, count } = await locals.supabase.from('task_checklist_items').delete({ count: 'exact' }).eq('id', itemId);
  if (error) return dbFail(error);
  if (!count) return fail('Not found', 404);
  return json({ ok: true });
};
