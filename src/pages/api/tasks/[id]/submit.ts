import type { APIRoute } from 'astro';
import { dbFail, fail, isResponse, json, parseBody, requireRole } from '../../../../lib/api';
import { fetchTask } from '../../../../lib/queries';
import { attachmentsBelongTo, submitSchema } from '../../../../lib/validation';
import { queueEmailDelivery } from '../../../../lib/email/notifications';

/** "Mark as Complete": moves the task to in_review with completion notes + proof. */
export const POST: APIRoute = async ({ params, request, locals }) => {
  const caller = requireRole(locals, ['dev']);
  if (isResponse(caller)) return caller;
  const id = params.id;
  if (!id) return fail('Missing task id', 400);

  const body = await parseBody(request, submitSchema);
  if (isResponse(body)) return body;
  if (!attachmentsBelongTo(id, body.attachments)) return fail('Attachment does not belong to this task', 422);

  const { error } = await locals.supabase.rpc('submit_task_for_review', {
    p_task_id: id,
    p_content: body.content,
    p_attachments: body.attachments,
  });
  if (error) return dbFail(error);
  queueEmailDelivery(request);
  return json({ task: await fetchTask(locals.supabase, id) });
};
