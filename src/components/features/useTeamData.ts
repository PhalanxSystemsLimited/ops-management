import { useCallback, useRef, useState } from 'react';
import { useRealtime } from '../../lib/client/realtime';
import { useRevalidateIfCached } from '../../lib/client/useRevalidateIfCached';
import { fetchEarnedBadges, fetchPeople, fetchTasks } from '../../lib/queries';
import { getBrowserSupabase } from '../../lib/supabase/browser';
import type { EarnedBadge, Profile, Task } from '../../lib/types';

export interface TeamData {
  tasks: Task[];
  people: Profile[];
  earned: EarnedBadge[];
}

/** Live company-wide data for admin / super views (RLS still hides the super admin from admins). */
export function useTeamData(initial: TeamData, channel: string, onRefreshed?: () => void) {
  const [data, setData] = useState<TeamData>(initial);
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const after = useRef(onRefreshed);
  after.current = onRefreshed;

  const refresh = useCallback(async () => {
    const supabase = getBrowserSupabase();
    const [tasks, people, earned] = await Promise.all([fetchTasks(supabase), fetchPeople(supabase), fetchEarnedBadges(supabase)]);
    setData({ tasks, people, earned });
    after.current?.();
  }, []);

  useRevalidateIfCached(refresh);

  useRealtime(channel, [{ table: 'tasks' }, { table: 'profiles' }, { table: 'user_badges', event: 'INSERT' }], (payloads) => {
    const ids = payloads
      .filter((p) => p.table === 'tasks')
      .map((p) => (p.new as { id?: string }).id)
      .filter((id): id is string => Boolean(id));
    void refresh().then(() => {
      if (!ids.length) return;
      setFlash(new Set(ids));
      setTimeout(() => setFlash(new Set()), 1500);
    });
  });

  const upsertTask = (task: Task) =>
    setData((d) => ({
      ...d,
      tasks: d.tasks.some((t) => t.id === task.id) ? d.tasks.map((t) => (t.id === task.id ? task : t)) : [task, ...d.tasks],
    }));

  return { ...data, refresh, flash, upsertTask };
}
