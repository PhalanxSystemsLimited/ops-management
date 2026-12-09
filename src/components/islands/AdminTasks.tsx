import { useCallback, useEffect, useMemo, useState, type DragEvent } from 'react';
import { api, errorMessage } from '../../lib/client/api';
import { confirmDialog } from '../../lib/client/confirm';
import { useRealtime } from '../../lib/client/realtime';
import { toast } from '../../lib/client/toast';
import { fmtDate, isOverdue, STATUS_META } from '../../lib/format';
import { fetchChecklistCounts, toPersonLite } from '../../lib/queries';
import { getBrowserSupabase } from '../../lib/supabase/browser';
import type { ChecklistCount, EarnedBadge, Profile, Task, TaskPriority, TaskStatus, UserRole } from '../../lib/types';
import { CreateTaskModal } from '../features/LazyModals';
import { useTeamData } from '../features/useTeamData';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/EmptyState';
import { Icon } from '../ui/Icon';
import { PriorityTag, StatusPill } from '../ui/Pills';

type SortKey = 'updated' | 'due' | 'priority' | 'key';
type View = 'list' | 'board';
const PRIORITY_RANK: Record<TaskPriority, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
const PAGE_SIZE = 25;
/** Board columns, in workflow order. Approved shows the most recent only. */
const BOARD_COLUMNS: TaskStatus[] = ['todo', 'in_progress', 'blocked', 'changes_requested', 'in_review', 'approved'];
const APPROVED_ON_BOARD = 20;
const VIEW_KEY = 'tasks-view';

interface Props {
  tasks: Task[];
  people: Profile[];
  earned: EarnedBadge[];
  initialStatus: TaskStatus | 'all';
  viewerRole: UserRole;
}

export default function AdminTasks(props: Props) {
  const team = useTeamData({ tasks: props.tasks, people: props.people, earned: props.earned }, 'admin-tasks');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<TaskStatus | 'all'>(props.initialStatus);
  const [assignee, setAssignee] = useState('all');
  const [sort, setSort] = useState<SortKey>('updated');
  const [creating, setCreating] = useState(false);
  const [view, setView] = useState<View>('list');
  const [page, setPage] = useState(0);
  const [checklists, setChecklists] = useState<Map<string, ChecklistCount>>(new Map());
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<TaskStatus | null>(null);
  const isSuper = props.viewerRole === 'super_admin';

  // Remember the chosen view (URL ?view= wins, then this browser's last choice).
  useEffect(() => {
    const fromUrl = new URLSearchParams(location.search).get('view');
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(VIEW_KEY);
    } catch {
      // storage unavailable
    }
    const initial = fromUrl ?? saved;
    if (initial === 'board' || initial === 'list') setView(initial);
  }, []);
  const changeView = (v: View) => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      // storage unavailable
    }
    const url = new URL(location.href);
    url.searchParams.set('view', v);
    history.replaceState(history.state, '', url);
  };

  const loadChecklists = useCallback(async () => setChecklists(await fetchChecklistCounts(getBrowserSupabase())), []);
  useEffect(() => {
    void loadChecklists();
  }, [loadChecklists]);
  useRealtime('admin-tasks-checklists', [{ table: 'task_checklist_items' }], () => void loadChecklists(), 600);

  const devs = team.people.filter((p) => p.role === 'dev');
  const assignable = devs.filter((d) => d.status !== 'deactivated').map(toPersonLite);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: team.tasks.length };
    for (const t of team.tasks) c[t.status] = (c[t.status] ?? 0) + 1;
    return c;
  }, [team.tasks]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = team.tasks.filter(
      (t) =>
        (status === 'all' || t.status === status) &&
        (assignee === 'all' || t.assigned_to === assignee) &&
        (!q ||
          t.title.toLowerCase().includes(q) ||
          t.task_key.toLowerCase().includes(q) ||
          (t.assignee?.full_name ?? '').toLowerCase().includes(q) ||
          t.tags.some((tag) => tag.toLowerCase().includes(q))),
    );
    return list.sort((a, b) => {
      if (sort === 'due') return (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999');
      if (sort === 'priority') return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (sort === 'key') return a.task_key.localeCompare(b.task_key, undefined, { numeric: true });
      return b.updated_at.localeCompare(a.updated_at);
    });
  }, [team.tasks, query, status, assignee, sort]);

  // Back to the first page whenever the filters change.
  useEffect(() => setPage(0), [query, status, assignee, sort]);
  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageItems = visible.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  // Board ignores the status tabs (columns are the statuses) but keeps search / assignee / sort.
  const boardSource = useMemo(() => {
    const q = query.trim().toLowerCase();
    return team.tasks
      .filter(
        (t) =>
          (assignee === 'all' || t.assigned_to === assignee) &&
          (!q ||
            t.title.toLowerCase().includes(q) ||
            t.task_key.toLowerCase().includes(q) ||
            (t.assignee?.full_name ?? '').toLowerCase().includes(q) ||
            t.tags.some((tag) => tag.toLowerCase().includes(q))),
      )
      .sort((a, b) => {
        if (sort === 'due') return (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999');
        if (sort === 'priority') return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        if (sort === 'key') return a.task_key.localeCompare(b.task_key, undefined, { numeric: true });
        return b.updated_at.localeCompare(a.updated_at);
      });
  }, [team.tasks, query, assignee, sort]);

  const moveTask = async (taskId: string, to: TaskStatus) => {
    const task = team.tasks.find((t) => t.id === taskId);
    if (!task || task.status === to) return;
    const ok = await confirmDialog({
      title: `Move ${task.task_key} to ${STATUS_META[to].label}?`,
      message: 'This is a super admin override. It is recorded in the task thread.',
      confirmLabel: `Move to ${STATUS_META[to].label}`,
      tone: 'warning',
      icon: 'swap_horiz',
    });
    if (!ok) return;
    try {
      const res = await api<{ task: Task }>(`/api/tasks/${taskId}`, { method: 'PATCH', body: { status: to } });
      team.upsertTask(res.task);
      toast(`${task.task_key} moved to ${STATUS_META[to].label}`);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  const statuses: Array<TaskStatus | 'all'> = ['all', 'in_review', 'blocked', 'changes_requested', 'in_progress', 'todo', 'approved'];

  return (
    <>
      <div className="flex flex-col gap-gutter-md lg:flex-row lg:items-center lg:justify-between">
        <div className={`-mx-gutter-lg flex gap-gutter-xs overflow-x-auto px-gutter-lg lg:mx-0 lg:px-0 ${view === 'board' ? 'invisible' : ''}`} role="tablist" aria-label="Filter by status">
          {statuses.map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={status === s}
              onClick={() => setStatus(s)}
              className={`shrink-0 rounded-sm px-gutter-md py-gutter-xs font-body text-label-md transition-colors ${
                status === s ? 'bg-primary text-on-primary' : 'border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low'
              }`}
            >
              {s === 'all' ? 'All' : STATUS_META[s].label} ({counts[s] ?? 0})
            </button>
          ))}
        </div>
        <div className="flex shrink-0 items-center gap-gutter-sm">
          <div className="inline-flex rounded-sm border border-outline-variant bg-surface-container-lowest p-0.5" role="group" aria-label="View">
            {(['list', 'board'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => changeView(v)}
                className={`inline-flex items-center gap-gutter-xs rounded-[4px] px-gutter-md py-gutter-xs font-body text-label-md transition-colors ${
                  view === v ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:bg-surface-container-low'
                }`}
              >
                <Icon name={v === 'list' ? 'view_list' : 'view_kanban'} size={18} />
                {v === 'list' ? 'List' : 'Board'}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setCreating(true)} className="btn btn-primary min-h-[40px]">
            <Icon name="add_task" /> New Task
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-gutter-sm sm:grid-cols-[1fr_auto_auto]">
        <div className="relative">
          <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by key, title, assignee or tag…" className="field pl-9" aria-label="Search tasks" />
        </div>
        <select className="field sm:w-48" value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label="Filter by assignee">
          <option value="all">All assignees</option>
          {devs.map((d) => (
            <option key={d.id} value={d.id}>
              {d.full_name}
            </option>
          ))}
        </select>
        <select className="field sm:w-40" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort tasks">
          <option value="updated">Recently updated</option>
          <option value="due">Due date</option>
          <option value="priority">Priority</option>
          <option value="key">Task key</option>
        </select>
      </div>

      {view === 'board' ? (
        <Board
          tasks={boardSource}
          checklists={checklists}
          flash={team.flash}
          canDrag={isSuper}
          dragging={dragging}
          dropTarget={dropTarget}
          onDragStart={setDragging}
          onDragEnd={() => {
            setDragging(null);
            setDropTarget(null);
          }}
          onDragOver={setDropTarget}
          onDrop={(to) => {
            const id = dragging;
            setDragging(null);
            setDropTarget(null);
            if (id) void moveTask(id, to);
          }}
        />
      ) : visible.length === 0 ? (
        <div className="card">
          <EmptyState icon="search_off" title={team.tasks.length ? 'No matching tasks' : 'No tasks yet'}>
            {team.tasks.length ? 'Adjust the filters or search.' : 'Create the first task to get the team moving.'}
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="card hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left">
              <thead className="border-b border-outline-variant bg-surface-container-low">
                <tr>
                  <th scope="col" className="th">ID</th>
                  <th scope="col" className="th">Title</th>
                  <th scope="col" className="th">Assignee</th>
                  <th scope="col" className="th">Status</th>
                  <th scope="col" className="th">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {pageItems.map((t) => (
                  <tr key={t.id} className={`cursor-pointer transition-colors hover:bg-surface-container-low/60 ${team.flash.has(t.id) ? 'animate-flash' : ''}`} onClick={() => window.location.assign(`/admin/tasks/${t.id}`)}>
                    <td className="td whitespace-nowrap font-mono text-mono-md tabular-nums text-on-surface-variant">{t.task_key}</td>
                    <td className="td">
                      <a href={`/admin/tasks/${t.id}`} className="block font-body text-title-md text-on-surface hover:text-primary hover:underline" onClick={(e) => e.stopPropagation()}>
                        {t.title}
                      </a>
                      <span className="flex flex-wrap items-center gap-x-gutter-sm">
                        <PriorityTag priority={t.priority} />
                        <ChecklistChip count={checklists.get(t.id)} />
                        {t.tags.slice(0, 3).map((tag) => (
                          <span key={tag} className="font-body text-label-sm text-on-surface-variant">
                            #{tag}
                          </span>
                        ))}
                      </span>
                    </td>
                    <td className="td">
                      {t.assignee ? (
                        <span className="flex items-center gap-gutter-sm whitespace-nowrap font-body text-body-md text-on-surface">
                          <Avatar name={t.assignee.full_name} src={t.assignee.avatar_url} size="sm" />
                          {t.assignee.full_name}
                        </span>
                      ) : (
                        <span className="font-body text-body-md text-on-surface-variant">Unassigned</span>
                      )}
                    </td>
                    <td className="td">
                      <StatusPill status={t.status} />
                    </td>
                    <td className={`td whitespace-nowrap font-mono text-mono-md tabular-nums ${isOverdue(t.due_date, t.status) ? 'text-error' : 'text-on-surface-variant'}`}>{fmtDate(t.due_date)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="flex flex-col gap-gutter-sm md:hidden">
            {pageItems.map((t) => (
              <li key={t.id}>
                <a href={`/admin/tasks/${t.id}`} className={`card flex flex-col gap-gutter-sm p-gutter-lg ${team.flash.has(t.id) ? 'animate-flash' : ''}`}>
                  <span className="flex items-center justify-between gap-gutter-sm">
                    <span className="font-mono text-mono-sm text-on-surface-variant">{t.task_key}</span>
                    <StatusPill status={t.status} />
                  </span>
                  <span className="font-body text-title-md text-on-surface">{t.title}</span>
                  <span className="flex items-center justify-between font-mono text-mono-sm text-on-surface-variant">
                    <span className="flex items-center gap-gutter-sm">
                      {t.assignee?.full_name ?? 'Unassigned'}
                      <ChecklistChip count={checklists.get(t.id)} />
                    </span>
                    <span className={isOverdue(t.due_date, t.status) ? 'text-error' : ''}>Due {fmtDate(t.due_date)}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>

          {pageCount > 1 && (
            <nav className="flex flex-col items-center justify-between gap-gutter-sm sm:flex-row" aria-label="Pages">
              <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant">
                Showing {safePage * PAGE_SIZE + 1}–{Math.min(visible.length, (safePage + 1) * PAGE_SIZE)} of {visible.length}
              </span>
              <span className="flex items-center gap-gutter-sm">
                <button type="button" className="btn btn-outline btn-sm" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>
                  <Icon name="arrow_back" size={18} /> Previous
                </button>
                <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant">
                  {safePage + 1} / {pageCount}
                </span>
                <button type="button" className="btn btn-outline btn-sm" disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)}>
                  Next <Icon name="arrow_forward" size={18} />
                </button>
              </span>
            </nav>
          )}
        </>
      )}

      <CreateTaskModal open={creating} onClose={() => setCreating(false)} devs={assignable} onCreated={team.upsertTask} />
    </>
  );
}

function ChecklistChip({ count }: { count: ChecklistCount | undefined }) {
  if (!count?.total) return null;
  const complete = count.done === count.total;
  return (
    <span
      className={`inline-flex items-center gap-0.5 font-mono text-mono-sm tabular-nums ${complete ? 'text-success' : 'text-on-surface-variant'}`}
      title={`Checklist: ${count.done} of ${count.total} done`}
    >
      <Icon name="checklist" size={14} />
      {count.done}/{count.total}
    </span>
  );
}

interface BoardProps {
  tasks: Task[];
  checklists: Map<string, ChecklistCount>;
  flash: Set<string>;
  canDrag: boolean;
  dragging: string | null;
  dropTarget: TaskStatus | null;
  onDragStart: (id: string) => void;
  onDragEnd: () => void;
  onDragOver: (status: TaskStatus | null) => void;
  onDrop: (status: TaskStatus) => void;
}

/** Kanban view: one column per status. Super admins can drag cards between columns. */
function Board({ tasks, checklists, flash, canDrag, dragging, dropTarget, onDragStart, onDragEnd, onDragOver, onDrop }: BoardProps) {
  const byStatus = useMemo(() => {
    const m = new Map<TaskStatus, Task[]>(BOARD_COLUMNS.map((c) => [c, []]));
    for (const t of tasks) m.get(t.status)?.push(t);
    return m;
  }, [tasks]);

  const allowDrop = (status: TaskStatus) => (e: DragEvent) => {
    if (!dragging) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dropTarget !== status) onDragOver(status);
  };

  return (
    <div className="flex flex-col gap-gutter-sm">
      {canDrag && (
        <p className="flex items-center gap-gutter-xs font-body text-label-md text-on-surface-variant">
          <Icon name="info" size={16} /> Drag a card to another column to override its status.
        </p>
      )}
      <div className="-mx-gutter-lg flex snap-x gap-gutter-md overflow-x-auto px-gutter-lg pb-gutter-sm lg:mx-0 lg:px-0">
        {BOARD_COLUMNS.map((status) => {
          const all = byStatus.get(status) ?? [];
          const shown = status === 'approved' ? all.slice(0, APPROVED_ON_BOARD) : all;
          const meta = STATUS_META[status];
          const isTarget = dropTarget === status && dragging !== null;
          return (
            <section
              key={status}
              aria-label={`${meta.label} (${all.length})`}
              onDragOver={allowDrop(status)}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onDragOver(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                onDrop(status);
              }}
              className={`flex w-72 shrink-0 snap-start flex-col gap-gutter-sm rounded-md border bg-surface-container-low p-gutter-sm transition-colors ${
                isTarget ? 'border-primary bg-primary-container/30' : 'border-outline-variant'
              }`}
            >
              <header className="flex items-center justify-between px-gutter-xs pt-gutter-xs">
                <span className="flex items-center gap-gutter-sm font-body text-title-md text-on-surface">
                  <span className={`h-2 w-2 rounded-full ${meta.dot}`} aria-hidden="true" />
                  {meta.label}
                </span>
                <span className="rounded-full bg-surface-container-high px-gutter-sm font-mono text-mono-sm tabular-nums text-on-surface-variant">{all.length}</span>
              </header>
              <ul className="flex min-h-16 flex-col gap-gutter-sm">
                {shown.map((t) => (
                  <li
                    key={t.id}
                    draggable={canDrag}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', t.id);
                      onDragStart(t.id);
                    }}
                    onDragEnd={onDragEnd}
                    className={`${canDrag ? 'cursor-grab active:cursor-grabbing' : ''} ${dragging === t.id ? 'opacity-40' : ''}`}
                  >
                    <a
                      href={`/admin/tasks/${t.id}`}
                      draggable={false}
                      className={`card flex flex-col gap-gutter-sm p-gutter-md transition-colors hover:border-primary ${flash.has(t.id) ? 'animate-flash' : ''}`}
                    >
                      <span className="flex items-center justify-between gap-gutter-sm">
                        <span className="font-mono text-mono-sm text-on-surface-variant">{t.task_key}</span>
                        <PriorityTag priority={t.priority} />
                      </span>
                      <span className="line-clamp-3 break-words font-body text-title-md text-on-surface">{t.title}</span>
                      <span className="flex items-center justify-between gap-gutter-sm">
                        <span className="flex min-w-0 items-center gap-gutter-xs font-body text-label-md text-on-surface-variant">
                          {t.assignee ? <Avatar name={t.assignee.full_name} src={t.assignee.avatar_url} size="sm" /> : null}
                          <span className="truncate">{t.assignee?.full_name ?? 'Unassigned'}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-gutter-sm">
                          <ChecklistChip count={checklists.get(t.id)} />
                          {t.due_date && (
                            <span className={`font-mono text-mono-sm tabular-nums ${isOverdue(t.due_date, t.status) ? 'text-error' : 'text-on-surface-variant'}`}>
                              {fmtDate(t.due_date)}
                            </span>
                          )}
                        </span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
              {status === 'approved' && all.length > shown.length && (
                <a href="/admin/tasks?status=approved&view=list" className="px-gutter-xs pb-gutter-xs font-body text-label-md text-primary hover:underline">
                  See all {all.length} approved in the list
                </a>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
