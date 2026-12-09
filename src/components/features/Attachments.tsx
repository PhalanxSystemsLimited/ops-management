import { useRef, useState } from 'react';
import { errorMessage } from '../../lib/client/api';
import { MAX_FILE_BYTES, resolveAttachmentUrl } from '../../lib/client/storage';
import { toast } from '../../lib/client/toast';
import type { Attachment } from '../../lib/types';
import { Icon } from '../ui/Icon';

export function AttachmentList({ items, compact = false }: { items: Attachment[]; compact?: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  if (!items.length) return null;

  const open = async (a: Attachment) => {
    try {
      setBusy(a.path ?? a.url ?? a.name);
      const url = await resolveAttachmentUrl(a);
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <ul className={`flex flex-wrap gap-gutter-xs ${compact ? '' : 'pt-gutter-xs'}`}>
      {items.map((a, i) => (
        <li key={`${a.path ?? a.url}-${i}`}>
          <button
            type="button"
            onClick={() => void open(a)}
            className="inline-flex max-w-[260px] items-center gap-gutter-xs rounded-sm border border-outline-variant bg-surface-container-low px-gutter-sm py-gutter-xs font-mono text-mono-sm text-primary hover:bg-surface-container hover:underline"
            title={a.kind === 'link' ? a.url : a.name}
          >
            <Icon name={busy === (a.path ?? a.url ?? a.name) ? 'progress_activity' : a.kind === 'link' ? 'link' : 'attach_file'} size={14} className={busy === (a.path ?? a.url ?? a.name) ? 'animate-spin' : ''} />
            <span className="truncate">{a.name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export interface PendingAttachments {
  links: Array<{ name: string; url: string }>;
  files: File[];
}

export const emptyPending = (): PendingAttachments => ({ links: [], files: [] });

/** Collects links (PR URLs, docs) and files; files are uploaded by the caller on submit. */
export function AttachmentPicker({
  value,
  onChange,
  allowFiles = true,
  disabled = false,
}: {
  value: PendingAttachments;
  onChange: (v: PendingAttachments) => void;
  allowFiles?: boolean;
  disabled?: boolean;
}) {
  const [url, setUrl] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const addLink = () => {
    const trimmed = url.trim();
    if (!trimmed) return;
    if (!/^https?:\/\/\S+$/i.test(trimmed)) {
      setUrlError('Enter a full http(s):// link');
      return;
    }
    let name = trimmed;
    try {
      const u = new URL(trimmed);
      name = (u.hostname + u.pathname).replace(/\/$/, '').slice(0, 120);
    } catch {
      /* keep raw */
    }
    onChange({ ...value, links: [...value.links, { name, url: trimmed }] });
    setUrl('');
    setUrlError(null);
  };

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const files = Array.from(list);
    const tooBig = files.find((f) => f.size > MAX_FILE_BYTES);
    if (tooBig) {
      toast(`${tooBig.name} is larger than 25 MB`, 'error');
      return;
    }
    onChange({ ...value, files: [...value.files, ...files].slice(0, 10) });
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <div className="flex flex-col gap-gutter-sm">
      <div className="flex gap-gutter-sm">
        <div className="relative flex-1">
          <Icon name="link" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" />
          <input
            type="url"
            value={url}
            disabled={disabled}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addLink();
              }
            }}
            placeholder="https://github.com/org/repo/pull/123"
            className="field pl-9 font-mono text-mono-md"
            aria-label="Add link"
          />
        </div>
        <button type="button" onClick={addLink} disabled={disabled || !url.trim()} className="btn btn-outline btn-sm">
          Add
        </button>
        {allowFiles && (
          <>
            <input ref={fileRef} type="file" multiple hidden onChange={(e) => addFiles(e.target.files)} />
            <button
              type="button"
              disabled={disabled}
              onClick={() => fileRef.current?.click()}
              className="btn btn-outline btn-sm"
              aria-label="Attach files"
            >
              <Icon name="attach_file" size={16} />
              <span className="hidden sm:inline">File</span>
            </button>
          </>
        )}
      </div>
      {urlError && <span className="font-body text-label-sm text-error">{urlError}</span>}
      {(value.links.length > 0 || value.files.length > 0) && (
        <ul className="flex flex-wrap gap-gutter-xs">
          {value.links.map((l, i) => (
            <li key={`l-${i}`} className="inline-flex items-center gap-1 rounded-sm bg-surface-container px-gutter-sm py-0.5 font-mono text-mono-sm animate-fade-in">
              <Icon name="link" size={14} />
              <span className="max-w-[200px] truncate">{l.name}</span>
              <button
                type="button"
                aria-label={`Remove ${l.name}`}
                onClick={() => onChange({ ...value, links: value.links.filter((_, j) => j !== i) })}
                className="text-on-surface-variant hover:text-error"
              >
                <Icon name="close" size={14} />
              </button>
            </li>
          ))}
          {value.files.map((f, i) => (
            <li key={`f-${i}`} className="inline-flex items-center gap-1 rounded-sm bg-surface-container px-gutter-sm py-0.5 font-mono text-mono-sm animate-fade-in">
              <Icon name="description" size={14} />
              <span className="max-w-[200px] truncate">{f.name}</span>
              <button
                type="button"
                aria-label={`Remove ${f.name}`}
                onClick={() => onChange({ ...value, files: value.files.filter((_, j) => j !== i) })}
                className="text-on-surface-variant hover:text-error"
              >
                <Icon name="close" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
