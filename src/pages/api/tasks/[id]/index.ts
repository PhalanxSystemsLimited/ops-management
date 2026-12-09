import type { APIRoute } from 'astro';
import { dbFail, fail, isResponse, json, parseBody, requireRole } from '../../../../lib/api';
import type { Database } from '../../../../lib/database.types';
import { fetchTask } from '../../../../lib/queries';
import { attachmentsBelongTo, updateTaskSchema } from '../../../../lib/validation';
import { queueEmailDelivery } from '../../../../lib/email/notifications';

/** Edit / reassign a task. Only the super admin may force a status override. */
export const PATCH: APIRoute = async ({ params, request, locals }) => {
  const caller = requireRole(locals, ['admin', 'super_admin']);
  if (isResponse(caller)) return caller;
  const id = params.id;
  if (!id) return fail('Missing task id', 400);

  const body = await parseBody(request, updateTaskSchema);
  if (isResponse(body)) return body;

  if (body.status !== undefined && caller.role !== 'super_admin') {
    return fail('Use the review actions to change a task status', 403);
  }
  if (body.attachments && !attachmentsBelongTo(id, body.attachments)) {
    return fail('Attachment does not belong to this task', 422);
  }

  const patch: Database['public']['Tables']['tasks']['Update'] = {};
  if (body.title !== undefined) patch.title = body.title;
  if (body.description !== undefined) patch.description = body.description;
  if (body.priority !== undefined) patch.priority = body.priority;
  if (body.tags !== undefined) patch.tags = body.tags;
  if (body.due_date !== undefined) patch.due_date = body.due_date;
  if (body.assigned_to !== undefined) patch.assigned_to = body.assigned_to;
  if (body.attachments !== undefined) patch.attachments = body.attachments;
  if (body.status !== undefined) patch.status = body.status;

  const { data, error } = await locals.supabase.from('tasks').update(patch).eq('id', id).select('id').maybeSingle();
  if (error) return dbFail(error);
  if (!data) return fail('Task not found', 404);

  if (body.status !== undefined) {
    // Super admin override is recorded in the thread.
    await locals.supabase.from('task_updates').insert({
      task_id: id,
      author_id: caller.id,
      update_type: 'comment',
      content: `Status overridden to ${body.status.replace(/_/g, ' ')} by a super admin.`,
    });
  }

  queueEmailDelivery(request);
  return json({ task: await fetchTask(locals.supabase, id) });
};

export const DELETE: APIRoute = async ({ params, locals }) => {
  const caller = requireRole(locals, ['admin', 'super_admin']);
  if (isResponse(caller)) return caller;
  const id = params.id;
  if (!id) return fail('Missing task id', 400);

  const { data: files } = await locals.supabase.storage.from('task-attachments').list(id, { limit: 1000 });
  if (files?.length) {
    await locals.supabase.storage.from('task-attachments').remove(files.map((f) => `${id}/${f.name}`));
  }

  const { error, count } = await locals.supabase.from('tasks').delete({ count: 'exact' }).eq('id', id);
  if (error) return dbFail(error);
  if (!count) return fail('Task not found', 404);
  return json({ ok: true });
};
