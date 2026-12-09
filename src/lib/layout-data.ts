import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';
import { fetchNotifications } from './queries';
import type { NotificationRow } from './types';

export interface LayoutData {
  /** Tasks waiting for review (only shown to admins / super admins). */
  reviewCount: number;
  notifications: NotificationRow[];
}

/**
 * Data the app shell (sidebar badge + notification bell) needs on every page.
 * Started by the middleware alongside the profile lookup so it doesn't add a
 * round trip after the page's own queries. Never rejects.
 */
export function loadLayoutData(client: SupabaseClient<Database>, userId: string): Promise<LayoutData> {
  const reviewCount = client
    .from('tasks')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'in_review')
    .then(
      ({ count }) => count ?? 0,
      () => 0,
    );
  const notifications = fetchNotifications(client, userId, 20).catch(() => [] as NotificationRow[]);
  return Promise.all([reviewCount, notifications]).then(([count, list]) => ({ reviewCount: count, notifications: list }));
}
