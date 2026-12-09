import { createServerClient, parseCookieHeader } from '@supabase/ssr';
import type { AstroCookies } from 'astro';
import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from 'astro:env/client';
import type { Database } from '../database.types';

export interface ServerClientContext {
  request: Request;
  cookies: AstroCookies;
  /** Headers the auth library asks us to put on the response (no-cache on cookie writes). */
  responseHeaders?: Record<string, string>;
}

/** Per-request Supabase client bound to the user's session cookies (RLS applies). */
export function createSupabaseServerClient(ctx: ServerClientContext) {
  return createServerClient<Database>(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return parseCookieHeader(ctx.request.headers.get('Cookie') ?? '').map(({ name, value }) => ({
          name,
          value: value ?? '',
        }));
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value, options } of cookiesToSet) {
          ctx.cookies.set(name, value, { ...options, path: options.path ?? '/' });
        }
        if (ctx.responseHeaders) Object.assign(ctx.responseHeaders, headers);
      },
    },
  });
}

export type ServerSupabase = ReturnType<typeof createSupabaseServerClient>;
