import { useMemo, useState } from 'react';
import { fmtDate, isOverdue, STATUS_META } from '../../lib/format';
import { toPersonLite } from '../../lib/queries';
import type { EarnedBadge, Profile, Task, TaskPriority, TaskStatus } from '../../lib/types';
import { CreateTaskModal } from '../features/TaskModals';
import { useTeamData } from '../features/useTeamData';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/EmptyState';
import { Icon } from '../ui/Icon';
import { PriorityTag, StatusPill } from '../ui/Pills';

type SortKey = 'updated' | 'due' | 'priority' | 'key';
const PRIORITY_RANK: Record<TaskPriority, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

interface Props {
  tasks: Task[];
  people: Profile[];
  earned: EarnedBadge[];
  initialStatus: TaskStatus | 'all';
}

export default function AdminTasks(props: Props) {
  const team = useTeamData({ tasks: props.tasks, people: props.people, earned: props.earned }, 'admin-tasks');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<TaskStatus | 'all'>(props.initialStatus);
  const [assignee, setAssignee] = useState('all');
  const [sort, setSort] = useState<SortKey>('updated');
  const [creating, setCreating] = useState(false);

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

  const statuses: Array<TaskStatus | 'all'> = ['all', 'in_review', 'blocked', 'changes_requested', 'in_progress', 'todo', 'approved'];

  return (
    <>
      <div className="flex flex-col gap-gutter-md lg:flex-row lg:items-center lg:justify-between">
        <div className="-mx-gutter-lg flex gap-gutter-xs overflow-x-auto px-gutter-lg lg:mx-0 lg:px-0" role="tablist" aria-label="Filter by status">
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
        <button type="button" onClick={() => setCreating(true)} className="btn btn-primary min-h-[40px] shrink-0">
          <Icon name="add_task" /> New Task
        </button>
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

      {visible.length === 0 ? (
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
                {visible.map((t) => (
                  <tr key={t.id} className={`cursor-pointer transition-colors hover:bg-surface-container-low/60 ${team.flash.has(t.id) ? 'animate-flash' : ''}`} onClick={() => window.location.assign(`/admin/tasks/${t.id}`)}>
                    <td className="td whitespace-nowrap font-mono text-mono-md tabular-nums text-on-surface-variant">{t.task_key}</td>
                    <td className="td">
                      <a href={`/admin/tasks/${t.id}`} className="block font-body text-title-md text-on-surface hover:text-primary hover:underline" onClick={(e) => e.stopPropagation()}>
                        {t.title}
                      </a>
                      <span className="flex flex-wrap items-center gap-x-gutter-sm">
                        <PriorityTag priority={t.priority} />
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
                          <Avatar name={t.assignee.full_name} size="sm" />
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
            {visible.map((t) => (
              <li key={t.id}>
                <a href={`/admin/tasks/${t.id}`} className={`card flex flex-col gap-gutter-sm p-gutter-lg ${team.flash.has(t.id) ? 'animate-flash' : ''}`}>
                  <span className="flex items-center justify-between gap-gutter-sm">
                    <span className="font-mono text-mono-sm text-on-surface-variant">{t.task_key}</span>
                    <StatusPill status={t.status} />
                  </span>
                  <span className="font-body text-title-md text-on-surface">{t.title}</span>
                  <span className="flex items-center justify-between font-mono text-mono-sm text-on-surface-variant">
                    <span>{t.assignee?.full_name ?? 'Unassigned'}</span>
                    <span className={isOverdue(t.due_date, t.status) ? 'text-error' : ''}>Due {fmtDate(t.due_date)}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}

      <CreateTaskModal open={creating} onClose={() => setCreating(false)} devs={assignable} onCreated={team.upsertTask} />
    </>
  );
}
