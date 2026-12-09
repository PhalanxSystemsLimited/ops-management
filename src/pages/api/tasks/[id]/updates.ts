import type { APIRoute } from 'astro';
import { dbFail, fail, isResponse, json, parseBody, requireRole } from '../../../../lib/api';
import { parseAttachments } from '../../../../lib/queries';
import { attachmentsBelongTo, taskUpdateSchema } from '../../../../lib/validation';

/** Post a comment or progress log entry to a task thread. */
export const POST: APIRoute = async ({ params, request, locals }) => {
  const caller = requireRole(locals);
  if (isResponse(caller)) return caller;
  const id = params.id;
  if (!id) return fail('Missing task id', 400);

  const body = await parseBody(request, taskUpdateSchema);
  if (isResponse(body)) return body;
  if (!attachmentsBelongTo(id, body.attachments)) return fail('Attachment does not belong to this task', 422);

  const { data, error } = await locals.supabase
    .from('task_updates')
    .insert({
      task_id: id,
      author_id: caller.id,
      update_type: body.update_type,
      content: body.content,
      attachments: body.attachments,
    })
    .select('*')
    .single();
  if (error || !data) return dbFail(error);
  return json({ update: { ...data, attachments: parseAttachments(data.attachments) } }, 201);
};
