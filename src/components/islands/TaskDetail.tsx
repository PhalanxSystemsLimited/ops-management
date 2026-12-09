import { useCallback, useEffect, useMemo, useRef, useState, type SubmitEvent } from 'react';
import { api, errorMessage } from '../../lib/client/api';
import { confirmDialog } from '../../lib/client/confirm';
import { useRealtime } from '../../lib/client/realtime';
import { useRevalidateIfCached } from '../../lib/client/useRevalidateIfCached';
import { uploadTaskFiles } from '../../lib/client/storage';
import { toast } from '../../lib/client/toast';
import { fmtDate, fmtDateTime, fromDateInput, isOverdue, STATUS_META, toDateInput } from '../../lib/format';
import { fetchTask, fetchTaskUpdates } from '../../lib/queries';
import { getBrowserSupabase } from '../../lib/supabase/browser';
import type { Attachment, PersonLite, Profile, Task, TaskPriority, TaskStatus, TaskUpdate } from '../../lib/types';
import { AttachmentList, AttachmentPicker, emptyPending, type PendingAttachments } from '../features/Attachments';
import { Checklist } from '../features/Checklist';
import { canSubmit, DevStatusSelect, useDevTaskActions } from '../features/DevTaskControls';
import { ReviewModal } from '../features/LazyModals';
import { SYSTEM_AUTHOR, TaskThread } from '../features/TaskThread';
import { Avatar } from '../ui/Avatar';
import { Field, FormError, Spinner } from '../ui/Field';
import { Icon } from '../ui/Icon';
import { Modal, ModalFooter } from '../ui/Modal';
import { PriorityTag, StatusPill } from '../ui/Pills';

interface Props {
  task: Task;
  updates: TaskUpdate[];
  viewer: Profile;
  devs: PersonLite[];
}

export default function TaskDetail(props: Props) {
  const [task, setTask] = useState(props.task);
  const [updates, setUpdates] = useState(props.updates);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [statusFlash, setStatusFlash] = useState(false);
  const [review, setReview] = useState<'approve' | 'request_changes' | null>(null);
  const [editing, setEditing] = useState(false);
  const isDev = props.viewer.role === 'dev';
  const isSuper = props.viewer.role === 'super_admin';
  const backHref = isDev ? '/dev/dashboard' : '/admin/tasks';

  const taskRef = useRef(task);
  taskRef.current = task;
  const updatesRef = useRef(updates);
  updatesRef.current = updates;

  const refresh = useCallback(async () => {
    const supabase = getBrowserSupabase();
    const [t, u] = await Promise.all([fetchTask(supabase, props.task.id), fetchTaskUpdates(supabase, props.task.id)]);
    if (!t) {
      toast('This task is no longer available', 'info');
      window.location.assign(backHref);
      return;
    }
    if (taskRef.current.status !== t.status) {
      setStatusFlash(true);
      setTimeout(() => setStatusFlash(false), 1400);
    }
    const known = new Set(updatesRef.current.map((x) => x.id));
    const added = u.filter((x) => !known.has(x.id)).map((x) => x.id);
    if (added.length) {
      setFresh(new Set(added));
      setTimeout(() => setFresh(new Set()), 1500);
    }
    setTask(t);
    setUpdates(u);
  }, [props.task.id, backHref]);

  useRevalidateIfCached(() => refresh());

  useRealtime(
    `task:${props.task.id}`,
    [
      { table: 'tasks', filter: `id=eq.${props.task.id}` },
      { table: 'task_updates', event: 'INSERT', filter: `task_id=eq.${props.task.id}` },
    ],
    () => void refresh(),
  );

  const onChanged = (t: Task) => {
    setTask(t);
    void refresh();
  };
  const devActions = useDevTaskActions(onChanged);

  const latestRevision = useMemo(() => [...updates].reverse().find((u) => u.update_type === 'revision_request'), [updates]);
  const latestSubmission = useMemo(() => [...updates].reverse().find((u) => u.update_type === 'submission'), [updates]);
  const overdue = isOverdue(task.due_date, task.status);

  return (
    <>
      <div className="flex flex-wrap items-center gap-gutter-sm">
        <span className="font-mono text-mono-md text-on-surface-variant">{task.task_key}</span>
        <StatusPill status={task.status} className={statusFlash ? 'animate-badge-unlock' : ''} />
        {task.revision_count > 0 && (
          <span className="rounded-full bg-surface-container-high px-gutter-sm py-0.5 font-mono text-mono-sm text-on-surface-variant">
            Revision {task.revision_count}
          </span>
        )}
      </div>

      {task.status === 'changes_requested' && latestRevision && (
        <div className="flex flex-col gap-gutter-sm rounded-md border-l-4 border-error bg-error-container p-gutter-lg text-on-error-container animate-fade-in">
          <p className="flex items-center gap-gutter-sm font-body text-title-md">
            <Icon name="undo" />
            Changes Requested by {latestRevision.author?.full_name ?? SYSTEM_AUTHOR} · {fmtDateTime(latestRevision.created_at)}
          </p>
          <p className="whitespace-pre-wrap font-body text-body-lg">{latestRevision.content}</p>
        </div>
      )}
      {task.status === 'blocked' && (
        <div className="flex items-center gap-gutter-sm rounded-md border-l-4 border-tertiary bg-tertiary-container p-gutter-md font-body text-label-lg text-on-tertiary-container">
          <Icon name="block" /> This task is flagged as blocked. See the latest note in the activity thread.
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-gutter-xl lg:grid-cols-3">
        <div className="flex flex-col gap-gutter-xl lg:col-span-2">
          {/* Brief */}
          <article className="card flex flex-col gap-gutter-lg p-gutter-lg md:p-gutter-xl">
            <header className="flex flex-col gap-gutter-sm">
              <div className="flex flex-wrap items-center gap-x-gutter-lg gap-y-gutter-xs font-mono text-mono-sm uppercase text-on-surface-variant">
                <PriorityTag priority={task.priority} />
                <span className={overdue ? 'text-error' : ''}>
                  Due: {fmtDate(task.due_date, true)}
                  {overdue ? ' · overdue' : ''}
                </span>
                <span>Category: {task.category}</span>
              </div>
              <h2 className="text-balance font-headline text-headline-md text-on-surface md:text-headline-lg">{task.title}</h2>
              {task.tags.length > 0 && (
                <ul className="flex flex-wrap gap-gutter-xs">
                  {task.tags.map((tag) => (
                    <li key={tag} className="rounded-full bg-secondary-container px-gutter-sm py-0.5 font-body text-label-sm text-on-secondary-container">
                      #{tag}
                    </li>
                  ))}
                </ul>
              )}
            </header>
            {task.description ? (
              <div className="whitespace-pre-wrap break-words font-body text-body-lg text-on-surface">{task.description}</div>
            ) : (
              <p className="font-body text-body-md italic text-on-surface-variant">No description provided.</p>
            )}
            {task.attachments.length > 0 && (
              <div className="flex flex-col gap-gutter-xs border-t border-outline-variant pt-gutter-md">
                <span className="font-body text-label-md text-on-surface-variant">Reference material</span>
                <AttachmentList items={task.attachments} />
              </div>
            )}
          </article>

          <Checklist taskId={task.id} canEdit={!isDev} canTick={!isDev || task.assigned_to === props.viewer.id} />

          {/* Work panel */}
          {isDev ? (
            <DevWorkPanel task={task} devActions={devActions} onPosted={() => void refresh()} />
          ) : (
            <AdminReviewPanel
              task={task}
              latestSubmission={latestSubmission ?? null}
              isSuper={isSuper}
              onReview={setReview}
              onEdit={() => setEditing(true)}
              onPosted={() => void refresh()}
              onChanged={onChanged}
            />
          )}

          {/* Thread */}
          <article className="card flex flex-col gap-gutter-lg p-gutter-lg md:p-gutter-xl">
            <h2 className="font-headline text-headline-md text-on-surface">Progress Log &amp; Activity</h2>
            <TaskThread updates={updates} highlightIds={fresh} />
          </article>
        </div>

        {/* Sidebar */}
        <aside className="flex flex-col gap-gutter-lg lg:sticky lg:top-20">
          <article className="card flex flex-col gap-gutter-md p-gutter-lg">
            <h2 className="font-body text-title-lg text-on-surface">People</h2>
            <PersonRow label="Assignee" person={task.assignee} href={!isDev && task.assignee ? `/admin/team/${task.assignee.id}` : undefined} />
            <PersonRow label="Created by" person={task.creator} />
          </article>

          {latestRevision && task.status !== 'changes_requested' && (
            <article className="card flex flex-col gap-gutter-sm p-gutter-lg">
              <h2 className="font-body text-title-lg text-on-surface">Last Review Feedback</h2>
              <p className="font-mono text-mono-sm text-on-surface-variant">
                {latestRevision.author?.full_name ?? SYSTEM_AUTHOR} · {fmtDateTime(latestRevision.created_at)}
              </p>
              <p className="whitespace-pre-wrap rounded-sm border-l-4 border-error bg-surface-container-low p-gutter-md font-body text-body-md text-on-surface">
                {latestRevision.content}
              </p>
            </article>
          )}

          <article className="card flex flex-col gap-gutter-sm p-gutter-lg">
            <h2 className="font-body text-title-lg text-on-surface">Timeline</h2>
            <dl className="grid grid-cols-2 gap-x-gutter-md gap-y-gutter-sm font-body text-body-md">
              <dt className="text-on-surface-variant">Created</dt>
              <dd className="text-right font-mono text-mono-sm text-on-surface">{fmtDateTime(task.created_at)}</dd>
              <dt className="text-on-surface-variant">Last update</dt>
              <dd className="text-right font-mono text-mono-sm text-on-surface">{fmtDateTime(task.updated_at)}</dd>
              <dt className="text-on-surface-variant">Submitted</dt>
              <dd className="text-right font-mono text-mono-sm text-on-surface">{fmtDateTime(task.completed_at)}</dd>
              <dt className="text-on-surface-variant">Approved</dt>
              <dd className="text-right font-mono text-mono-sm text-on-surface">{fmtDateTime(task.approved_at)}</dd>
              <dt className="text-on-surface-variant">Revisions</dt>
              <dd className="text-right font-mono text-mono-sm text-on-surface">{task.revision_count}</dd>
            </dl>
          </article>
        </aside>
      </div>

      {isDev && devActions.modals}
      {!isDev && (
        <>
          <ReviewModal task={review ? task : null} mode={review ?? 'approve'} devs={props.devs} onClose={() => setReview(null)} onDone={onChanged} />
          <EditTaskModal open={editing} task={task} devs={props.devs} isSuper={isSuper} onClose={() => setEditing(false)} onSaved={onChanged} />
        </>
      )}
    </>
  );
}

function PersonRow({ label, person, href }: { label: string; person: PersonLite | null; href?: string }) {
  const body = (
    <div className="flex items-center gap-gutter-md">
      <Avatar name={person?.full_name ?? SYSTEM_AUTHOR} src={person?.avatar_url} size="sm" tone={person ? 'primary' : 'neutral'} />
      <div className="min-w-0">
        <p className="font-body text-label-sm uppercase text-on-surface-variant">{label}</p>
        <p className="truncate font-body text-title-md text-on-surface">{person?.full_name ?? (label === 'Assignee' ? 'Unassigned' : SYSTEM_AUTHOR)}</p>
        {person?.job_title && <p className="truncate font-mono text-mono-sm text-on-surface-variant">{person.job_title}</p>}
      </div>
    </div>
  );
  return href ? (
    <a href={href} className="-m-gutter-xs rounded-sm p-gutter-xs hover:bg-surface-container-low">
      {body}
    </a>
  ) : (
    body
  );
}

// ---------------------------------------------------------------------------
// Composer (comments / progress notes with attachments)
// ---------------------------------------------------------------------------
function Composer({ task, defaultType, onPosted }: { task: Task; defaultType: 'comment' | 'progress_log'; onPosted: () => void }) {
  const [content, setContent] = useState('');
  const [type, setType] = useState<'comment' | 'progress_log'>(defaultType);
  const [pending, setPending] = useState<PendingAttachments>(emptyPending());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const files = pending.files.length ? await uploadTaskFiles(task.id, pending.files) : [];
      const attachments: Attachment[] = [...pending.links.map((l) => ({ kind: 'link' as const, name: l.name, url: l.url })), ...files];
      await api(`/api/tasks/${task.id}/updates`, { body: { content, update_type: type, attachments } });
      setContent('');
      setPending(emptyPending());
      toast(type === 'progress_log' ? 'Progress update posted' : 'Comment posted');
      onPosted();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-gutter-md">
      <div className="flex gap-gutter-xs" role="radiogroup" aria-label="Update type">
        {(['progress_log', 'comment'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={type === t}
            onClick={() => setType(t)}
            className={`rounded-sm px-gutter-md py-gutter-xs font-body text-label-md transition-colors ${
              type === t ? 'bg-primary-container text-on-primary-container' : 'text-on-surface-variant hover:bg-surface-container-low'
            }`}
          >
            {t === 'progress_log' ? 'Progress update' : 'Comment'}
          </button>
        ))}
      </div>
      <textarea
        className="field min-h-[96px]"
        rows={4}
        required
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder={type === 'progress_log' ? 'What did you get done? What is next?' : 'Ask a question or leave a note…'}
        aria-label="Update text"
      />
      <AttachmentPicker value={pending} onChange={setPending} disabled={busy} />
      <FormError message={error} />
      <div className="flex justify-end">
        <button type="submit" disabled={busy || !content.trim()} className="btn btn-outline">
          {busy ? <Spinner /> : <Icon name="send" />}
          Post {type === 'progress_log' ? 'Update' : 'Comment'}
        </button>
      </div>
    </form>
  );
}

function DevWorkPanel({
  task,
  devActions,
  onPosted,
}: {
  task: Task;
  devActions: ReturnType<typeof useDevTaskActions>;
  onPosted: () => void;
}) {
  const locked = task.status === 'in_review' || task.status === 'approved';
  return (
    <article className="card flex flex-col gap-gutter-lg p-gutter-lg md:p-gutter-xl">
      <header className="flex flex-col gap-gutter-xs">
        <h2 className="font-headline text-headline-md text-on-surface">Progress Notes &amp; Proof Submission</h2>
        <p className="font-body text-body-md text-on-surface-variant">
          {task.status === 'in_review'
            ? 'Your submission is with an admin for review. You will be notified of the decision.'
            : task.status === 'approved'
              ? 'This task is approved and counted toward your progress.'
              : 'Marking complete transitions this task to Pending Review.'}
        </p>
      </header>

      <div className="flex flex-col gap-gutter-md rounded-md bg-surface-container-low p-gutter-md sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-gutter-md">
          <span className="font-body text-label-md text-on-surface">Workflow status</span>
          <DevStatusSelect task={task} disabled={devActions.pendingId === task.id} onChange={(s: TaskStatus) => void devActions.changeStatus(task, s)} />
        </div>
        {canSubmit(task.status) && (
          <button type="button" onClick={() => devActions.openSubmit(task)} className="btn btn-primary min-h-[40px]">
            <Icon name="task_alt" />
            {task.status === 'changes_requested' ? 'Resubmit for Review' : 'Mark as Complete'}
          </button>
        )}
        {locked && (
          <span className="inline-flex items-center gap-gutter-xs font-body text-label-md text-on-surface-variant">
            <Icon name={STATUS_META[task.status].icon} /> {STATUS_META[task.status].label}
          </span>
        )}
      </div>

      {task.status !== 'approved' && <Composer task={task} defaultType="progress_log" onPosted={onPosted} />}
    </article>
  );
}

function AdminReviewPanel({
  task,
  latestSubmission,
  isSuper,
  onReview,
  onEdit,
  onPosted,
  onChanged,
}: {
  task: Task;
  latestSubmission: TaskUpdate | null;
  isSuper: boolean;
  onReview: (mode: 'approve' | 'request_changes') => void;
  onEdit: () => void;
  onPosted: () => void;
  onChanged: (t: Task) => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const canReview = task.status === 'in_review' || (isSuper && task.status !== 'approved');

  const remove = async () => {
    const ok = await confirmDialog({
      title: `Delete ${task.task_key}?`,
      message: task.title,
      points: ['Its activity thread and all attachments are removed permanently.', 'This cannot be undone.'],
      confirmLabel: 'Delete task',
      tone: 'danger',
      icon: 'delete',
    });
    if (!ok) return;
    setDeleting(true);
    try {
      await api(`/api/tasks/${task.id}`, { method: 'DELETE' });
      toast(`${task.task_key} deleted`);
      window.location.assign('/admin/tasks');
    } catch (err) {
      toast(errorMessage(err), 'error');
      setDeleting(false);
    }
  };

  const reopen = async () => {
    try {
      const res = await api<{ task: Task }>(`/api/tasks/${task.id}`, { method: 'PATCH', body: { status: 'changes_requested' } });
      toast(`${task.task_key} reopened`);
      onChanged(res.task);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  return (
    <article className="card flex flex-col gap-gutter-lg p-gutter-lg md:p-gutter-xl">
      <header className="flex flex-col gap-gutter-sm sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="font-headline text-headline-md text-on-surface">Review &amp; Management</h2>
          <p className="font-body text-body-md text-on-surface-variant">
            {task.status === 'in_review' ? 'Inspect the submission below, then approve or return it with feedback.' : `Current status: ${STATUS_META[task.status].label}.`}
          </p>
        </div>
        <div className="flex shrink-0 gap-gutter-sm">
          <button type="button" onClick={onEdit} className="btn btn-outline btn-sm">
            <Icon name="edit" size={16} /> Edit
          </button>
          <button type="button" onClick={() => void remove()} disabled={deleting} className="btn btn-danger btn-sm">
            <Icon name="delete" size={16} /> Delete
          </button>
        </div>
      </header>

      {latestSubmission && (task.status === 'in_review' || task.status === 'approved') && (
        <div className="flex flex-col gap-gutter-sm rounded-md border-l-4 border-warning bg-warning-container/40 p-gutter-md">
          <p className="font-mono text-mono-sm text-on-surface-variant">
            Submitted by {latestSubmission.author?.full_name ?? SYSTEM_AUTHOR} · {fmtDateTime(latestSubmission.created_at)}
          </p>
          <p className="whitespace-pre-wrap font-body text-body-md text-on-surface">{latestSubmission.content}</p>
          <AttachmentList items={latestSubmission.attachments} />
        </div>
      )}

      {canReview && (
        <div className="flex flex-col gap-gutter-sm sm:flex-row sm:justify-end">
          <button type="button" onClick={() => onReview('request_changes')} className="btn btn-outline min-h-[40px]">
            <Icon name="undo" /> Request Changes
          </button>
          <button type="button" onClick={() => onReview('approve')} className="btn btn-success min-h-[40px]">
            <Icon name="task_alt" /> Approve Task
          </button>
        </div>
      )}
      {isSuper && task.status === 'approved' && (
        <div className="flex justify-end">
          <button type="button" onClick={() => void reopen()} className="btn btn-outline btn-sm">
            <Icon name="restart_alt" size={16} /> Override: reopen task
          </button>
        </div>
      )}

      <div className="border-t border-outline-variant pt-gutter-lg">
        <Composer task={task} defaultType="comment" onPosted={onPosted} />
      </div>
    </article>
  );
}

function EditTaskModal({
  open,
  task,
  devs,
  isSuper,
  onClose,
  onSaved,
}: {
  open: boolean;
  task: Task;
  devs: PersonLite[];
  isSuper: boolean;
  onClose: () => void;
  onSaved: (t: Task) => void;
}) {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [priority, setPriority] = useState<TaskPriority>(task.priority);
  const [due, setDue] = useState(toDateInput(task.due_date));
  const [assignee, setAssignee] = useState(task.assigned_to ?? '');
  const [tags, setTags] = useState(task.tags.join(', '));
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(task.title);
    setDescription(task.description);
    setPriority(task.priority);
    setDue(toDateInput(task.due_date));
    setAssignee(task.assigned_to ?? '');
    setTags(task.tags.join(', '));
    setStatus(task.status);
    setError(null);
  }, [open, task]);

  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        title,
        description,
        priority,
        tags: tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      };
      if (due !== toDateInput(task.due_date)) body.due_date = fromDateInput(due);
      if (assignee && assignee !== task.assigned_to) body.assigned_to = assignee;
      if (isSuper && status !== task.status) body.status = status;
      const res = await api<{ task: Task }>(`/api/tasks/${task.id}`, { method: 'PATCH', body });
      toast(`${task.task_key} updated`);
      onSaved(res.task);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Edit Task" subtitle={task.task_key} size="lg">
      <form onSubmit={submit} className="flex flex-col gap-gutter-lg p-gutter-lg md:p-gutter-xl">
        <Field label="Title">
          <input className="field" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <div className="grid grid-cols-1 gap-gutter-lg sm:grid-cols-2">
          <Field label="Assignee">
            <select className="field" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              {!task.assigned_to && <option value="">Unassigned</option>}
              {devs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.full_name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Priority">
            <select className="field" value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)}>
              <option value="urgent">P0 — Urgent</option>
              <option value="high">P1 — High</option>
              <option value="medium">P2 — Medium</option>
              <option value="low">P3 — Low</option>
            </select>
          </Field>
          <Field label="Due date">
            <input className="field font-mono text-mono-md" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
          <Field label="Tags" hint="Comma separated">
            <input className="field" value={tags} onChange={(e) => setTags(e.target.value)} />
          </Field>
          {isSuper && (
            <Field label="Status override" hint="Super admin only — bypasses the review workflow">
              <select className="field" value={status} onChange={(e) => setStatus(e.target.value as TaskStatus)}>
                {(Object.keys(STATUS_META) as TaskStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_META[s].label}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
        <Field label="Description">
          <textarea className="field min-h-[140px]" rows={6} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <FormError message={error} />
        <ModalFooter>
          <button type="button" onClick={onClose} className="btn btn-outline">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="btn btn-primary">
            {busy ? <Spinner /> : <Icon name="save" />}
            Save Changes
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
