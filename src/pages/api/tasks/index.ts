import type { APIRoute } from 'astro';
import { dbFail, isResponse, json, parseBody, requireRole } from '../../../lib/api';
import { fetchTask } from '../../../lib/queries';
import { createTaskSchema } from '../../../lib/validation';
import { queueEmailDelivery } from '../../../lib/email/notifications';

/** Create and assign a task (admins and super admin). */
export const POST: APIRoute = async ({ request, locals }) => {
  const caller = requireRole(locals, ['admin', 'super_admin']);
  if (isResponse(caller)) return caller;

  const body = await parseBody(request, createTaskSchema);
  if (isResponse(body)) return body;

  const { data, error } = await locals.supabase
    .from('tasks')
    .insert({
      title: body.title,
      description: body.description,
      priority: body.priority,
      category: body.category,
      tags: body.tags,
      due_date: body.due_date,
      assigned_to: body.assigned_to,
      created_by: caller.id,
      attachments: body.links.map((l) => ({ kind: 'link', name: l.name, url: l.url })),
    })
    .select('id')
    .single();
  if (error || !data) return dbFail(error);

  const task = await fetchTask(locals.supabase, data.id);
  queueEmailDelivery(request);
  return json({ task }, 201);
};
