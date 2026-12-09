import type { APIRoute } from 'astro';
import { json } from '../../../lib/api';

export const POST: APIRoute = async ({ request, locals, redirect }) => {
  await locals.supabase.auth.signOut();
  const wantsHtml = (request.headers.get('accept') ?? '').includes('text/html');
  return wantsHtml ? redirect('/login', 303) : json({ redirect: '/login' });
};
