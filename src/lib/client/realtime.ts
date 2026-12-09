import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { useEffect, useRef } from 'react';
import { getBrowserSupabase } from '../supabase/browser';

export interface RealtimeSpec {
  table: 'tasks' | 'task_updates' | 'notifications' | 'user_badges' | 'profiles' | 'task_checklist_items';
  event?: '*' | 'INSERT' | 'UPDATE' | 'DELETE';
  /** PostgREST-style filter, e.g. `assigned_to=eq.<uuid>` */
  filter?: string;
}

type Payload = RealtimePostgresChangesPayload<Record<string, unknown>>;

/**
 * Subscribe to Postgres changes (RLS-filtered by Supabase Realtime) and run
 * `onChange` — debounced, so bursts of trigger writes cause a single refetch.
 */
export function useRealtime(channelKey: string, specs: RealtimeSpec[], onChange: (payloads: Payload[]) => void, debounceMs = 250) {
  const handler = useRef(onChange);
  handler.current = onChange;
  const specsKey = JSON.stringify(specs);

  useEffect(() => {
    const supabase = getBrowserSupabase();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let buffer: Payload[] = [];
    let cancelled = false;

    const flush = () => {
      const batch = buffer;
      buffer = [];
      if (!cancelled && batch.length) handler.current(batch);
    };

    const channel = supabase.channel(`${channelKey}:${Math.random().toString(36).slice(2, 8)}`);
    for (const spec of JSON.parse(specsKey) as RealtimeSpec[]) {
      channel.on(
        'postgres_changes',
        { event: spec.event ?? '*', schema: 'public', table: spec.table, ...(spec.filter ? { filter: spec.filter } : {}) },
        (payload: Payload) => {
          buffer.push(payload);
          clearTimeout(timer);
          timer = setTimeout(flush, debounceMs);
        },
      );
    }

    // Realtime needs the user's JWT to evaluate RLS for each change.
    void supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      if (data.session) supabase.realtime.setAuth(data.session.access_token);
      channel.subscribe();
    });

    return () => {
      cancelled = true;
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [channelKey, specsKey, debounceMs]);
}
