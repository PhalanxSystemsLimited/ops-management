import { useEffect, useState, type SubmitEvent } from 'react';
import { api, errorMessage } from '../../lib/client/api';
import { uploadTaskFiles } from '../../lib/client/storage';
import { toast } from '../../lib/client/toast';
import { fromDateInput, toDateInput } from '../../lib/format';
import type { Attachment, PersonLite, Task, TaskPriority } from '../../lib/types';
import { Field, FormError, Spinner } from '../ui/Field';
import { Icon } from '../ui/Icon';
import { Modal, ModalFooter } from '../ui/Modal';
import { AttachmentPicker, emptyPending, type PendingAttachments } from './Attachments';

const CATEGORY_SUGGESTIONS = ['OPS', 'API', 'SEC', 'WEB', 'MOB', 'DATA', 'INFRA', 'DS', 'QA', 'BIL'];

async function materialize(taskId: string, pending: PendingAttachments): Promise<Attachment[]> {
  const links: Attachment[] = pending.links.map((l) => ({ kind: 'link', name: l.name, url: l.url }));
  const files = pending.files.length ? await uploadTaskFiles(taskId, pending.files) : [];
  return [...links, ...files];
}

// ---------------------------------------------------------------------------
// Create / assign task
// ---------------------------------------------------------------------------
export function CreateTaskModal({
  open,
  onClose,
  devs,
  defaultAssignee,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  devs: PersonLite[];
  defaultAssignee?: string;
  onCreated?: (task: Task) => void;
}) {
  const [title, setTitle] = useState('');
  const [assignee, setAssignee] = useState(defaultAssignee ?? '');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [due, setDue] = useState('');
  const [category, setCategory] = useState('OPS');
  const [tags, setTags] = useState('');
  const [description, setDescription] = useState('');
  const [pending, setPending] = useState<PendingAttachments>(emptyPending());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTitle('');
      setAssignee(defaultAssignee ?? '');
      setPriority('medium');
      setDue('');
      setTags('');
      setDescription('');
      setPending(emptyPending());
      setError(null);
    }
  }, [open, defaultAssignee]);

  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { task } = await api<{ task: Task }>('/api/tasks', {
        body: {
          title,
          description,
          priority,
          category,
          tags: tags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          due_date: fromDateInput(due),
          assigned_to: assignee,
          links: pending.links,
        },
      });
      let created = task;
      if (pending.files.length) {
        const attachments = await materialize(task.id, pending);
        const res = await api<{ task: Task }>(`/api/tasks/${task.id}`, { method: 'PATCH', body: { attachments } });
        created = res.task;
      }
      toast(`${created.task_key} assigned to ${created.assignee?.full_name ?? 'developer'}`);
      onCreated?.(created);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Assign New Task" subtitle="Create a task and assign it to a developer" size="lg">
      <form onSubmit={submit} className="flex flex-col gap-gutter-lg p-gutter-lg md:p-gutter-xl">
        <Field label="Task title">
          <input className="field" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Implement OAuth2 token revocation webhook" />
        </Field>
        <div className="grid grid-cols-1 gap-gutter-lg sm:grid-cols-2">
          <Field label="Assign to" hint={devs.length ? undefined : 'Invite a developer first'}>
            <select className="field" required value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              <option value="" disabled>
                Select developer…
              </option>
              {devs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.full_name}
                  {d.job_title ? ` — ${d.job_title}` : ''}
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
            <input className="field font-mono text-mono-md" type="date" value={due} min={toDateInput(new Date().toISOString())} onChange={(e) => setDue(e.target.value)} />
          </Field>
          <Field label="Category (key prefix)" hint="Tasks are numbered like OPS-42">
            <input
              className="field font-mono uppercase"
              list="category-suggestions"
              required
              pattern="[A-Za-z][A-Za-z0-9]{1,7}"
              maxLength={8}
              value={category}
              onChange={(e) => setCategory(e.target.value.toUpperCase())}
            />
            <datalist id="category-suggestions">
              {CATEGORY_SUGGESTIONS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
        </div>
        <Field label="Tags" hint="Comma separated, e.g. backend, billing">
          <input className="field" value={tags} onChange={(e) => setTags(e.target.value)} />
        </Field>
        <Field label="Description & acceptance criteria">
          <textarea className="field min-h-[120px]" rows={5} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What needs to be done, and how will we know it's done?" />
        </Field>
        <div className="flex flex-col gap-gutter-xs">
          <span className="field-label">Reference links & files</span>
          <AttachmentPicker value={pending} onChange={setPending} disabled={busy} />
        </div>
        <FormError message={error} />
        <ModalFooter>
          <button type="button" onClick={onClose} className="btn btn-outline">
            Cancel
          </button>
          <button type="submit" disabled={busy || !assignee} className="btn btn-primary">
            {busy ? <Spinner /> : <Icon name="add_task" />}
            Assign Task
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Admin review: approve or request changes
// ---------------------------------------------------------------------------
export function ReviewModal({
  task,
  mode,
  devs,
  onClose,
  onDone,
}: {
  task: Task | null;
  mode: 'approve' | 'request_changes';
  devs: PersonLite[];
  onClose: () => void;
  onDone?: (task: Task) => void;
}) {
  const [note, setNote] = useState('');
  const [due, setDue] = useState('');
  const [reassign, setReassign] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (task) {
      setNote('');
      setDue(toDateInput(task.due_date));
      setReassign('');
      setError(null);
    }
  }, [task, mode]);

  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    if (!task) return;
    setBusy(true);
    setError(null);
    try {
      const dueChanged = due !== toDateInput(task.due_date) && due !== '';
      const res = await api<{ task: Task }>(`/api/tasks/${task.id}/review`, {
        body: {
          decision: mode,
          note: note.trim() || undefined,
          due_date: mode === 'request_changes' && dueChanged ? fromDateInput(due) : undefined,
          reassign_to: mode === 'request_changes' && reassign ? reassign : undefined,
        },
      });
      toast(mode === 'approve' ? `${task.task_key} approved` : `Changes requested on ${task.task_key}`, mode === 'approve' ? 'success' : 'info');
      onDone?.(res.task);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const approve = mode === 'approve';
  return (
    <Modal open={Boolean(task)} onClose={onClose} title={approve ? 'Approve Task' : 'Request Changes'} subtitle={task ? `${task.task_key} — ${task.title}` : undefined}>
      <form onSubmit={submit} className="flex flex-col gap-gutter-lg p-gutter-lg md:p-gutter-xl">
        {approve ? (
          <>
            <p className="font-body text-body-md text-on-surface-variant">
              Approving finalizes the task and updates <strong className="text-on-surface">{task?.assignee?.full_name ?? 'the developer'}</strong>'s progress and badges.
            </p>
            <Field label="Approval note (optional)">
              <textarea className="field" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Great work — verified on staging." />
            </Field>
          </>
        ) : (
          <>
            <Field label="Required changes for the developer">
              <textarea
                className="field min-h-[120px]"
                rows={5}
                required
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Be specific: what is missing, and what evidence do you need to approve?"
              />
            </Field>
            <div className="grid grid-cols-1 gap-gutter-lg sm:grid-cols-2">
              <Field label="Due date">
                <input className="field font-mono text-mono-md" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
              </Field>
              <Field label="Reassign to (optional)">
                <select className="field" value={reassign} onChange={(e) => setReassign(e.target.value)}>
                  <option value="">Keep {task?.assignee?.full_name ?? 'current assignee'}</option>
                  {devs
                    .filter((d) => d.id !== task?.assigned_to)
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.full_name}
                      </option>
                    ))}
                </select>
              </Field>
            </div>
          </>
        )}
        <FormError message={error} />
        <ModalFooter>
          <button type="button" onClick={onClose} className="btn btn-outline">
            Cancel
          </button>
          <button type="submit" disabled={busy || (!approve && !note.trim())} className={`btn ${approve ? 'btn-success' : 'btn-primary'}`}>
            {busy ? <Spinner /> : <Icon name={approve ? 'task_alt' : 'undo'} />}
            {approve ? 'Approve Task' : 'Return Task'}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Developer: Mark as Complete (submit proof → in_review)
// ---------------------------------------------------------------------------
export function SubmitWorkModal({ task, onClose, onDone }: { task: Task | null; onClose: () => void; onDone?: (task: Task) => void }) {
  const [content, setContent] = useState('');
  const [pending, setPending] = useState<PendingAttachments>(emptyPending());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (task) {
      setContent('');
      setPending(emptyPending());
      setError(null);
    }
  }, [task]);

  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    if (!task) return;
    setBusy(true);
    setError(null);
    try {
      const attachments = await materialize(task.id, pending);
      const res = await api<{ task: Task }>(`/api/tasks/${task.id}/submit`, { body: { content, attachments } });
      toast(`${task.task_key} submitted for review`);
      onDone?.(res.task);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={Boolean(task)} onClose={onClose} title="Mark as Complete" subtitle={task ? `${task.task_key} — ${task.title}` : undefined}>
      <form onSubmit={submit} className="flex flex-col gap-gutter-lg p-gutter-lg md:p-gutter-xl">
        <p className="flex items-start gap-gutter-sm rounded-sm bg-warning-container px-gutter-md py-gutter-sm font-body text-label-md text-on-warning-container">
          <Icon name="info" size={18} />
          Submitting moves this task to <strong>Pending Review</strong>. It counts toward your progress once an admin approves it.
        </p>
        <Field label="Completion notes & verification summary">
          <textarea
            className="field min-h-[120px]"
            rows={5}
            required
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="What did you deliver, how was it verified, and anything the reviewer should know?"
          />
        </Field>
        <div className="flex flex-col gap-gutter-xs">
          <span className="field-label">Proof of work (PR links, screenshots, logs)</span>
          <AttachmentPicker value={pending} onChange={setPending} disabled={busy} />
        </div>
        <FormError message={error} />
        <ModalFooter>
          <button type="button" onClick={onClose} className="btn btn-outline">
            Cancel
          </button>
          <button type="submit" disabled={busy || !content.trim()} className="btn btn-primary">
            {busy ? <Spinner /> : <Icon name="send" />}
            Submit for Review
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Developer: flag a blocker (note required)
// ---------------------------------------------------------------------------
export function BlockerModal({ task, onClose, onDone }: { task: Task | null; onClose: () => void; onDone?: (task: Task) => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (task) {
      setNote('');
      setError(null);
    }
  }, [task]);

  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    if (!task) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ task: Task }>(`/api/tasks/${task.id}/status`, { body: { status: 'blocked', note } });
      toast(`${task.task_key} flagged as blocked — admins notified`, 'info');
      onDone?.(res.task);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={Boolean(task)} onClose={onClose} title="Flag a Blocker" subtitle={task ? `${task.task_key} — ${task.title}` : undefined}>
      <form onSubmit={submit} className="flex flex-col gap-gutter-lg p-gutter-lg md:p-gutter-xl">
        <Field label="What is blocking you?" hint="Admins are alerted immediately.">
          <textarea className="field min-h-[100px]" rows={4} required value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Waiting on staging credentials from the infra team." />
        </Field>
        <FormError message={error} />
        <ModalFooter>
          <button type="button" onClick={onClose} className="btn btn-outline">
            Cancel
          </button>
          <button type="submit" disabled={busy || !note.trim()} className="btn btn-primary">
            {busy ? <Spinner /> : <Icon name="block" />}
            Flag as Blocked
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
