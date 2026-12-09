import { createBrowserClient } from '@supabase/ssr';
import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from 'astro:env/client';
import type { Database } from '../database.types';

let client: ReturnType<typeof createBrowserClient<Database>> | undefined;

/** Singleton browser client. Shares the session cookies written by the server. */
export function getBrowserSupabase() {
  if (!client) {
    client = createBrowserClient<Database>(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY, {
      auth: { detectSessionInUrl: false, flowType: 'pkce' },
    });
  }
  return client;
}

export type BrowserSupabase = ReturnType<typeof getBrowserSupabase>;
