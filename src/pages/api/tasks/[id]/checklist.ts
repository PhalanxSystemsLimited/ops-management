import type { APIRoute } from 'astro';
import { dbFail, fail, isResponse, json, parseBody, requireRole } from '../../../../lib/api';
import { checklistAddSchema } from '../../../../lib/validation';

/** Add a checklist item (admins / super admins; enforced again by RLS). */
export const POST: APIRoute = async ({ params, request, locals }) => {
  const caller = requireRole(locals, ['admin', 'super_admin']);
  if (isResponse(caller)) return caller;
  const id = params.id;
  if (!id) return fail('Missing task id', 400);

  const body = await parseBody(request, checklistAddSchema);
  if (isResponse(body)) return body;

  const { data: last, error: lastError } = await locals.supabase
    .from('task_checklist_items')
    .select('position')
    .eq('task_id', id)
    .order('position', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lastError) return dbFail(lastError);

  const { data, error } = await locals.supabase
    .from('task_checklist_items')
    .insert({ task_id: id, title: body.title, position: (last?.position ?? 0) + 1 })
    .select('*')
    .single();
  if (error || !data) return dbFail(error);
  return json({ item: data }, 201);
};
