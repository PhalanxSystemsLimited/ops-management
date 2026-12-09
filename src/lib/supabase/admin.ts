import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { SUPABASE_SERVICE_ROLE_KEY } from 'astro:env/server';
import type { Database } from '../database.types';

/**
 * Service-role client. BYPASSES RLS — server-only, use exclusively inside
 * API routes after the caller's role has been verified.
 */
export function createSupabaseAdminClient() {
  return createClient<Database>(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
