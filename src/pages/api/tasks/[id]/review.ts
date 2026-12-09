import type { APIRoute } from 'astro';
import { dbFail, fail, isResponse, json, parseBody, requireRole } from '../../../../lib/api';
import { fetchTask } from '../../../../lib/queries';
import { reviewSchema } from '../../../../lib/validation';
import { queueEmailDelivery } from '../../../../lib/email/notifications';

/** Admin decision on a submitted task: approve, or request changes (optionally reassign / new due date). */
export const POST: APIRoute = async ({ params, request, locals }) => {
  const caller = requireRole(locals, ['admin', 'super_admin']);
  if (isResponse(caller)) return caller;
  const id = params.id;
  if (!id) return fail('Missing task id', 400);

  const body = await parseBody(request, reviewSchema);
  if (isResponse(body)) return body;
  if (body.decision === 'request_changes' && !body.note) {
    return fail('Explain what needs to change', 422);
  }

  const { error } = await locals.supabase.rpc('review_task', {
    p_task_id: id,
    p_decision: body.decision,
    p_note: body.note ?? null,
    p_due_date: body.due_date ?? null,
    p_reassign_to: body.reassign_to ?? null,
  });
  if (error) return dbFail(error);
  queueEmailDelivery(request);
  return json({ task: await fetchTask(locals.supabase, id) });
};
