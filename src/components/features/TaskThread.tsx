import { fmtDateTime } from '../../lib/format';
import type { TaskUpdate, TaskUpdateType } from '../../lib/types';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { AttachmentList } from './Attachments';

const TYPE_META: Record<TaskUpdateType, { label: string; icon: string; cls: string }> = {
  comment: { label: 'Comment', icon: 'chat_bubble', cls: 'bg-surface-container text-on-surface-variant' },
  progress_log: { label: 'Progress update', icon: 'edit_note', cls: 'bg-primary-container text-on-primary-container' },
  submission: { label: 'Submitted for review', icon: 'upload_file', cls: 'bg-warning-container text-on-warning-container' },
  revision_request: { label: 'Changes requested', icon: 'undo', cls: 'bg-error-container text-on-error-container' },
  approval: { label: 'Approved', icon: 'task_alt', cls: 'bg-success-container text-on-success-container' },
  status_change: { label: 'Status change', icon: 'swap_horiz', cls: 'bg-surface-container-high text-on-surface-variant' },
};

/** Label for entries with no author (system events or removed accounts). */
export const SYSTEM_AUTHOR = 'System';

/** Chronological work thread: notes, submissions, review feedback, status changes. */
export function TaskThread({ updates, highlightIds }: { updates: TaskUpdate[]; highlightIds?: Set<string> }) {
  if (!updates.length) {
    return <p className="py-gutter-lg text-center font-body text-body-md text-on-surface-variant">No activity yet. Updates and submissions will appear here.</p>;
  }
  return (
    <ol className="relative flex flex-col gap-gutter-lg">
      <span aria-hidden="true" className="absolute bottom-2 left-[17px] top-2 w-px bg-outline-variant" />
      {updates.map((u) => {
        const meta = TYPE_META[u.update_type];
        const emphasized = u.update_type === 'revision_request' || u.update_type === 'submission' || u.update_type === 'approval';
        return (
          <li key={u.id} className={`relative flex gap-gutter-md ${highlightIds?.has(u.id) ? 'animate-flash rounded-md' : ''}`}>
            <span className={`relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ring-4 ring-surface-container-lowest ${meta.cls}`}>
              <Icon name={meta.icon} size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-gutter-sm gap-y-0.5">
                <span className="inline-flex items-center gap-gutter-xs font-body text-title-md text-on-surface">
                  {u.author && <Avatar name={u.author.full_name} src={u.author.avatar_url} size="sm" tone="neutral" />}
                  {u.author?.full_name ?? SYSTEM_AUTHOR}
                </span>
                <span className="font-body text-label-md text-on-surface-variant">{meta.label}</span>
                <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant">{fmtDateTime(u.created_at)}</span>
              </div>
              {u.content && (
                <div
                  className={`mt-gutter-xs whitespace-pre-wrap break-words font-body text-body-md text-on-surface ${
                    emphasized ? `rounded-sm border-l-4 p-gutter-md ${u.update_type === 'revision_request' ? 'border-error bg-error-container/40' : u.update_type === 'approval' ? 'border-success bg-success-container/40' : 'border-warning bg-warning-container/40'}` : ''
                  }`}
                >
                  {u.content}
                </div>
              )}
              <AttachmentList items={u.attachments} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}
