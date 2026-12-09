import { useState } from 'react';
import { api, errorMessage } from '../../lib/client/api';
import { toast } from '../../lib/client/toast';
import { STATUS_META } from '../../lib/format';
import type { Task, TaskStatus } from '../../lib/types';
import { StatusPill } from '../ui/Pills';
import { BlockerModal, SubmitWorkModal } from './LazyModals';

/** Status options a developer may pick from the current status. */
export function devStatusOptions(status: TaskStatus): TaskStatus[] {
  switch (status) {
    case 'todo':
      return ['todo', 'in_progress', 'blocked'];
    case 'in_progress':
      return ['in_progress', 'todo', 'blocked'];
    case 'blocked':
      return ['blocked', 'in_progress', 'todo'];
    case 'changes_requested':
      return ['changes_requested', 'in_progress', 'blocked'];
    default:
      return [];
  }
}

export const canSubmit = (status: TaskStatus) => status === 'todo' || status === 'in_progress' || status === 'changes_requested';

/** Shared state + modals for developer task actions (status switch, blocker, submit). */
export function useDevTaskActions(onChanged: (task: Task) => void) {
  const [blockerTask, setBlockerTask] = useState<Task | null>(null);
  const [submitTask, setSubmitTask] = useState<Task | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const changeStatus = async (task: Task, status: TaskStatus) => {
    if (status === task.status) return;
    if (status === 'blocked') {
      setBlockerTask(task);
      return;
    }
    setPendingId(task.id);
    try {
      const res = await api<{ task: Task }>(`/api/tasks/${task.id}/status`, { body: { status } });
      toast(`${task.task_key} → ${STATUS_META[status].label}`);
      onChanged(res.task);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setPendingId(null);
    }
  };

  const modals = (
    <>
      <BlockerModal task={blockerTask} onClose={() => setBlockerTask(null)} onDone={onChanged} />
      <SubmitWorkModal task={submitTask} onClose={() => setSubmitTask(null)} onDone={onChanged} />
    </>
  );

  return { changeStatus, openSubmit: setSubmitTask, pendingId, modals };
}

export function DevStatusSelect({
  task,
  disabled,
  onChange,
}: {
  task: Task;
  disabled?: boolean;
  onChange: (status: TaskStatus) => void;
}) {
  const options = devStatusOptions(task.status);
  if (!options.length) return <StatusPill status={task.status} />;
  return (
    <select
      aria-label={`Change status for ${task.task_key}`}
      value={task.status}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as TaskStatus)}
      className="field w-auto min-w-[150px] py-gutter-xs font-body text-label-md"
    >
      {options.map((s) => (
        <option key={s} value={s} disabled={s === 'changes_requested'}>
          {STATUS_META[s].label}
        </option>
      ))}
    </select>
  );
}
