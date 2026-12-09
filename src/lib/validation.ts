import { z } from 'astro/zod';

import { PASSWORD_RULES } from './password-rules';

export { PASSWORD_RULES };

export const passwordSchema = z
  .string()
  .max(128)
  .refine((v) => PASSWORD_RULES.every((r) => r.test(v)), {
    message: 'Password must be 12+ characters with an uppercase letter, a digit and a symbol',
  });

const httpUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => /^https?:\/\//i.test(v), { message: 'Links must start with http:// or https://' });

export const attachmentSchema = z.union([
  z.object({ kind: z.literal('link'), name: z.string().trim().min(1).max(200), url: httpUrl }),
  z.object({ kind: z.literal('file'), name: z.string().trim().min(1).max(200), path: z.string().min(3).max(500) }),
]);
export const attachmentsSchema = z.array(attachmentSchema).max(20).default([]);
export type AttachmentInput = z.infer<typeof attachmentSchema>;

/** File attachments must live under the task's own storage folder. */
export function attachmentsBelongTo(taskId: string, attachments: AttachmentInput[]): boolean {
  return attachments.every((a) => a.kind === 'link' || (a.path.startsWith(`${taskId}/`) && !a.path.includes('..')));
}

const isoDate = z
  .string()
  .refine((v) => !Number.isNaN(Date.parse(v)), { message: 'Invalid date' })
  .nullable();

export const priorityEnum = z.enum(['low', 'medium', 'high', 'urgent']);
export const statusEnum = z.enum(['todo', 'in_progress', 'blocked', 'in_review', 'changes_requested', 'approved']);

export const loginSchema = z.object({
  email: z.email().max(320),
  password: z.string().min(1).max(128),
});

export const forgotSchema = z.object({ email: z.email().max(320) });

export const activateSchema = z.object({
  password: passwordSchema,
  full_name: z.string().trim().min(1).max(120).optional(),
});

export const inviteSchema = z.object({
  full_name: z.string().trim().min(1, 'Name is required').max(120),
  email: z.email().max(320),
  job_title: z.string().trim().max(120).default(''),
  role: z.enum(['dev', 'admin', 'super_admin']),
});

export const createTaskSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200),
  description: z.string().trim().max(20000).default(''),
  priority: priorityEnum.default('medium'),
  category: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9]{1,7}$/, 'Category must be 2–8 letters/digits, e.g. OPS')
    .default('OPS'),
  tags: z.array(z.string().trim().min(1).max(32)).max(10).default([]),
  due_date: isoDate.default(null),
  assigned_to: z.uuid('Pick an assignee'),
  links: z.array(z.object({ name: z.string().trim().min(1).max(200), url: httpUrl })).max(20).default([]),
});

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(20000),
    priority: priorityEnum,
    tags: z.array(z.string().trim().min(1).max(32)).max(10),
    due_date: isoDate,
    assigned_to: z.uuid(),
    attachments: z.array(attachmentSchema).max(20),
    status: statusEnum,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

export const devStatusSchema = z.object({
  status: z.enum(['todo', 'in_progress', 'blocked']),
  note: z.string().trim().max(5000).optional(),
});

export const submitSchema = z.object({
  content: z.string().trim().min(1, 'Describe what you completed').max(20000),
  attachments: attachmentsSchema,
});

export const reviewSchema = z.object({
  decision: z.enum(['approve', 'request_changes']),
  note: z.string().trim().max(10000).optional(),
  due_date: isoDate.optional(),
  reassign_to: z.uuid().nullable().optional(),
});

export const taskUpdateSchema = z.object({
  update_type: z.enum(['comment', 'progress_log']).default('comment'),
  content: z.string().trim().min(1, 'Write something first').max(20000),
  attachments: attachmentsSchema,
});

export const notificationsSchema = z.object({
  ids: z.array(z.uuid()).max(200).optional(),
  all: z.boolean().optional(),
});

export const superUserSchema = z
  .object({
    role: z.enum(['dev', 'admin', 'super_admin']),
    status: z.enum(['active', 'deactivated']),
    full_name: z.string().trim().min(1).max(120),
    job_title: z.string().trim().max(120),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

/** Self-service profile edits (PATCH /api/me). */
export const meSchema = z
  .object({
    full_name: z.string().trim().min(1).max(120).optional(),
    job_title: z.string().trim().max(120).optional(),
    avatar_url: z.string().trim().max(1000).nullable().optional(),
    email_notifications: z.boolean().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Nothing to update' });

export const checklistAddSchema = z.object({
  title: z.string().trim().min(1, 'Write the item first').max(300),
});

export const checklistUpdateSchema = z
  .object({
    is_done: z.boolean().optional(),
    title: z.string().trim().min(1).max(300).optional(),
  })
  .refine((v) => v.is_done !== undefined || v.title !== undefined, { message: 'Nothing to update' });
