import type { APIContext } from 'astro';
import type { z } from 'astro/zod';
import type { Profile, UserRole } from './types';

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export function fail(message: string, status = 400): Response {
  return json({ error: message }, status);
}

/** Returns the caller's profile, or a 401/403 Response. */
export function requireRole(locals: APIContext['locals'], roles?: UserRole[]): Profile | Response {
  const profile = locals.profile;
  if (!locals.user || !profile) return fail('Not authenticated', 401);
  if (profile.status !== 'active') return fail('Account is not active', 403);
  if (roles && !roles.includes(profile.role)) return fail('Forbidden', 403);
  return profile;
}

export async function parseBody<S extends z.ZodType>(request: Request, schema: S): Promise<z.infer<S> | Response> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return fail('Invalid JSON body');
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue?.path.length ? `${issue.path.join('.')}: ` : '';
    return fail(`${where}${issue?.message ?? 'Invalid input'}`, 422);
  }
  return result.data;
}

/** Normalises Postgres / PostgREST errors (including RAISE EXCEPTION messages). */
export function dbFail(error: { message: string; code?: string } | null | undefined, fallback = 'Request failed'): Response {
  if (!error) return fail(fallback, 500);
  if (error.code === '42501' || /row-level security/i.test(error.message)) return fail('Not allowed', 403);
  if (error.code === 'PGRST116') return fail('Not found', 404);
  if (error.code === '42P01' || error.code === 'PGRST205' || /could not find the table/i.test(error.message)) {
    return fail('This feature needs the latest database migration. Run it in Supabase → SQL Editor.', 503);
  }
  return fail(error.message || fallback, 400);
}

export const isResponse = (value: unknown): value is Response => value instanceof Response;
