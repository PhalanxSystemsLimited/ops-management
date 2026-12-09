import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../lib/client/api';
import { useRealtime } from '../../lib/client/realtime';
import { toast } from '../../lib/client/toast';
import { relativeTime } from '../../lib/format';
import { fetchNotifications } from '../../lib/queries';
import { getBrowserSupabase } from '../../lib/supabase/browser';
import type { NotificationRow, UserRole } from '../../lib/types';
import { Icon } from '../ui/Icon';

const TYPE_ICON: Record<string, string> = {
  task_assigned: 'assignment_ind',
  task_unassigned: 'assignment_return',
  task_blocked: 'block',
  task_submitted: 'rate_review',
  changes_requested: 'undo',
  task_approved: 'task_alt',
  badge_awarded: 'military_tech',
  task_comment: 'chat_bubble',
  due_date_changed: 'event',
  due_soon: 'alarm',
  task_overdue: 'warning',
};

/** Header bell with live unread count, dropdown list and toasts for new events. */
export default function NotificationBell({ userId, role, initial }: { userId: string; role: UserRole; initial: NotificationRow[] }) {
  const [items, setItems] = useState(initial);
  const [open, setOpen] = useState(false);
  const [ring, setRing] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const unread = items.filter((n) => !n.is_read).length;

  const taskHref = (taskId: string) => (role === 'dev' ? `/dev/tasks/${taskId}` : `/admin/tasks/${taskId}`);

  const reload = useCallback(async () => {
    setItems(await fetchNotifications(getBrowserSupabase(), userId));
  }, [userId]);

  useRealtime(`notifications:${userId}`, [{ table: 'notifications', event: 'INSERT', filter: `recipient_id=eq.${userId}` }], (payloads) => {
    for (const p of payloads) {
      const row = p.new as Partial<NotificationRow>;
      if (row.message) toast(row.message, row.type === 'badge_awarded' ? 'badge' : 'info', row.type ? TYPE_ICON[row.type] : undefined);
    }
    setRing(true);
    setTimeout(() => setRing(false), 1000);
    void reload();
  });

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (panel.current && !panel.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const markAll = async () => {
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await api('/api/notifications', { body: { all: true } }).catch(() => reload());
  };

  const openItem = async (n: NotificationRow) => {
    if (!n.is_read) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
      void api('/api/notifications', { body: { ids: [n.id] } }).catch(() => undefined);
    }
    setOpen(false);
    if (n.task_id) window.location.assign(taskHref(n.task_id));
  };

  return (
    <div className="relative" ref={panel}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications${unread ? ` (${unread} unread)` : ''}`}
        aria-expanded={open}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-sm text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
      >
        <Icon name="notifications" size={20} filled={unread > 0} className={ring ? 'animate-bounce' : ''} />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-error px-1 font-mono text-[10px] font-semibold text-on-error animate-fade-in">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-2 top-16 z-40 flex max-h-[70vh] flex-col overflow-hidden rounded-md border border-outline-variant bg-surface-container-lowest shadow-xl animate-modal-enter sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-96">
          <header className="flex items-center justify-between border-b border-outline-variant px-gutter-lg py-gutter-md">
            <h2 className="font-body text-title-md text-on-surface">Notifications</h2>
            <button type="button" onClick={() => void markAll()} disabled={!unread} className="font-body text-label-md text-primary hover:underline disabled:opacity-40 disabled:no-underline">
              Mark all read
            </button>
          </header>
          <ul className="divide-y divide-outline-variant overflow-y-auto">
            {items.length === 0 && <li className="px-gutter-lg py-gutter-xl text-center font-body text-body-md text-on-surface-variant">You're all caught up.</li>}
            {items.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => void openItem(n)}
                  className={`flex w-full items-start gap-gutter-md px-gutter-lg py-gutter-md text-left transition-colors hover:bg-surface-container-low ${n.is_read ? '' : 'bg-primary-container/30'}`}
                >
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-container text-on-surface-variant">
                    <Icon name={TYPE_ICON[n.type] ?? 'notifications'} size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-body text-body-md text-on-surface">{n.message}</span>
                    <span className="font-mono text-mono-sm text-on-surface-variant">{relativeTime(n.created_at)}</span>
                  </span>
                  {!n.is_read && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
