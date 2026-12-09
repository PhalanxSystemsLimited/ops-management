import { useCallback, useEffect, useState, type SubmitEvent } from 'react';
import { api, errorMessage } from '../../lib/client/api';
import { confirmDialog } from '../../lib/client/confirm';
import { useRealtime } from '../../lib/client/realtime';
import { toast } from '../../lib/client/toast';
import { fetchChecklist } from '../../lib/queries';
import { getBrowserSupabase } from '../../lib/supabase/browser';
import type { ChecklistItem } from '../../lib/types';
import { Spinner } from '../ui/Field';
import { Icon } from '../ui/Icon';
import { ProgressBar } from '../ui/ProgressBar';

/**
 * Task checklist (subtasks). Staff add / remove items; the assignee (and staff)
 * tick them off. Updates live for everyone viewing the task.
 */
export function Checklist({ taskId, canEdit, canTick }: { taskId: string; canEdit: boolean; canTick: boolean }) {
  const [items, setItems] = useState<ChecklistItem[] | null | undefined>(undefined); // undefined = loading, null = not set up
  const [draft, setDraft] = useState('');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    setItems(await fetchChecklist(getBrowserSupabase(), taskId));
  }, [taskId]);

  useEffect(() => {
    void load();
  }, [load]);

  useRealtime(`checklist:${taskId}`, [{ table: 'task_checklist_items', filter: `task_id=eq.${taskId}` }], () => void load());

  const mark = (id: string, on: boolean) =>
    setBusy((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const toggle = async (item: ChecklistItem) => {
    mark(item.id, true);
    setItems((list) => list?.map((i) => (i.id === item.id ? { ...i, is_done: !item.is_done } : i)));
    try {
      await api(`/api/checklist/${item.id}`, { method: 'PATCH', body: { is_done: !item.is_done } });
    } catch (err) {
      toast(errorMessage(err), 'error');
      await load();
    } finally {
      mark(item.id, false);
    }
  };

  const add = async (e: SubmitEvent) => {
    e.preventDefault();
    const title = draft.trim();
    if (!title) return;
    setAdding(true);
    try {
      const res = await api<{ item: ChecklistItem }>(`/api/tasks/${taskId}/checklist`, { body: { title } });
      setItems((list) => [...(list ?? []), res.item]);
      setDraft('');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setAdding(false);
    }
  };

  const remove = async (item: ChecklistItem) => {
    const ok = await confirmDialog({ title: 'Remove this checklist item?', message: item.title, confirmLabel: 'Remove', tone: 'danger', icon: 'delete' });
    if (!ok) return;
    mark(item.id, true);
    try {
      await api(`/api/checklist/${item.id}`, { method: 'DELETE' });
      setItems((list) => list?.filter((i) => i.id !== item.id));
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      mark(item.id, false);
    }
  };

  // Not set up yet (migration not run): tell staff, stay out of developers' way.
  if (items === null) {
    if (!canEdit) return null;
    return (
      <article className="card flex items-center gap-gutter-sm p-gutter-lg font-body text-body-md text-on-surface-variant">
        <Icon name="checklist" /> Checklists need the latest database migration (supabase/migrations).
      </article>
    );
  }
  if (items === undefined) {
    return (
      <article className="card flex items-center gap-gutter-sm p-gutter-lg font-body text-body-md text-on-surface-variant">
        <Spinner /> Loading checklist…
      </article>
    );
  }
  if (!items.length && !canEdit) return null;

  const done = items.filter((i) => i.is_done).length;

  return (
    <article className="card flex flex-col gap-gutter-md p-gutter-lg md:p-gutter-xl">
      <header className="flex items-center justify-between gap-gutter-md">
        <h2 className="flex items-center gap-gutter-sm font-headline text-headline-md text-on-surface">
          <Icon name="checklist" /> Checklist
        </h2>
        {items.length > 0 && (
          <span className="font-mono text-mono-md tabular-nums text-on-surface-variant">
            {done}/{items.length} done
          </span>
        )}
      </header>
      {items.length > 0 && <ProgressBar value={Math.round((done / items.length) * 100)} label="Checklist progress" size="sm" />}

      {items.length > 0 ? (
        <ul className="flex flex-col divide-y divide-outline-variant">
          {items.map((item) => {
            const pending = busy.has(item.id);
            return (
              <li key={item.id} className="flex items-center gap-gutter-md py-gutter-sm">
                <label className={`flex min-w-0 flex-1 items-start gap-gutter-md ${canTick ? 'cursor-pointer' : 'cursor-default'}`}>
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-primary)]"
                    checked={item.is_done}
                    disabled={!canTick || pending}
                    onChange={() => void toggle(item)}
                  />
                  <span className={`break-words font-body text-body-lg ${item.is_done ? 'text-on-surface-variant line-through' : 'text-on-surface'}`}>{item.title}</span>
                </label>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => void remove(item)}
                    disabled={pending}
                    aria-label={`Remove ${item.title}`}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-on-surface-variant hover:bg-surface-container-low hover:text-error"
                  >
                    <Icon name="close" size={18} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="font-body text-body-md text-on-surface-variant">Break this task into steps the developer can tick off.</p>
      )}

      {canEdit && (
        <form onSubmit={add} className="flex gap-gutter-sm">
          <input className="field" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a step…" maxLength={300} aria-label="New checklist item" />
          <button type="submit" className="btn btn-outline shrink-0" disabled={adding || !draft.trim()}>
            {adding ? <Spinner /> : <Icon name="add" size={18} />} Add
          </button>
        </form>
      )}
    </article>
  );
}
