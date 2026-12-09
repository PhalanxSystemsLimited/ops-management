import { useEffect, useRef, useState, type ChangeEvent, type SubmitEvent } from 'react';
import { api, errorMessage } from '../../lib/client/api';
import { compressAvatar, formatBytes, type CompressedImage } from '../../lib/client/image';
import { uploadAvatar } from '../../lib/client/storage';
import { toast } from '../../lib/client/toast';
import { ROLE_LABEL } from '../../lib/format';
import type { Profile } from '../../lib/types';
import { Avatar } from '../ui/Avatar';
import { Field, FormError, Spinner } from '../ui/Field';
import { Icon } from '../ui/Icon';
import { Modal, ModalFooter } from '../ui/Modal';

export const OPEN_PROFILE_EVENT = 'app:open-profile';

/**
 * "My profile" dialog, opened from the sidebar card or the header avatar
 * (any element with [data-open-profile]). Mounted once in AppLayout.
 */
export default function ProfileHost({ profile }: { profile: Profile }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = e.target instanceof Element ? e.target.closest('[data-open-profile]') : null;
      if (!el) return;
      e.preventDefault();
      setOpen(true);
    };
    const onEvent = () => setOpen(true);
    document.addEventListener('click', onClick);
    window.addEventListener(OPEN_PROFILE_EVENT, onEvent);
    return () => {
      document.removeEventListener('click', onClick);
      window.removeEventListener(OPEN_PROFILE_EVENT, onEvent);
    };
  }, []);

  return <ProfileModal open={open} onClose={() => setOpen(false)} profile={profile} />;
}

function ProfileModal({ open, onClose, profile }: { open: boolean; onClose: () => void; profile: Profile }) {
  const [fullName, setFullName] = useState(profile.full_name);
  const [jobTitle, setJobTitle] = useState(profile.job_title ?? '');
  const [emailOn, setEmailOn] = useState(profile.email_notifications !== false);
  const [photo, setPhoto] = useState<{ image: CompressedImage; preview: string } | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setFullName(profile.full_name);
    setJobTitle(profile.job_title ?? '');
    setEmailOn(profile.email_notifications !== false);
    setPhoto(null);
    setRemovePhoto(false);
    setError(null);
  }, [open, profile]);

  // Free the preview object URL when it changes or the dialog unmounts.
  useEffect(() => () => (photo ? URL.revokeObjectURL(photo.preview) : undefined), [photo]);

  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setCompressing(true);
    try {
      const image = await compressAvatar(file);
      setPhoto({ image, preview: URL.createObjectURL(image.blob) });
      setRemovePhoto(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setCompressing(false);
    }
  };

  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {};
      if (fullName.trim() !== profile.full_name) body.full_name = fullName;
      if (jobTitle.trim() !== (profile.job_title ?? '')) body.job_title = jobTitle;
      if (emailOn !== (profile.email_notifications !== false)) body.email_notifications = emailOn;
      if (photo) body.avatar_url = await uploadAvatar(profile.id, photo.image.blob, photo.image.type);
      else if (removePhoto) body.avatar_url = null;
      if (!Object.keys(body).length) {
        onClose();
        return;
      }
      await api('/api/me', { method: 'PATCH', body });
      toast('Profile updated');
      // Avatars and names appear across server-rendered pages: reload to show them everywhere.
      window.location.reload();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const shownSrc = photo?.preview ?? (removePhoto ? null : profile.avatar_url);

  return (
    <Modal open={open} onClose={busy ? () => undefined : onClose} title="My profile" subtitle={profile.email}>
      <form onSubmit={submit} className="flex flex-col gap-gutter-lg p-gutter-lg md:p-gutter-xl">
        <div className="flex items-center gap-gutter-lg">
          <div className="relative">
            <Avatar name={fullName || profile.full_name} src={shownSrc} size="xl" />
            {compressing && (
              <span className="absolute inset-0 flex items-center justify-center rounded-full bg-inverse-surface/50 text-inverse-on-surface">
                <Spinner />
              </span>
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-gutter-xs">
            <div className="flex flex-wrap gap-gutter-sm">
              <button type="button" className="btn btn-outline btn-sm" disabled={busy || compressing} onClick={() => fileInput.current?.click()}>
                <Icon name="photo_camera" size={18} />
                {shownSrc ? 'Change photo' : 'Upload photo'}
              </button>
              {shownSrc && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={busy || compressing}
                  onClick={() => {
                    setPhoto(null);
                    setRemovePhoto(true);
                  }}
                >
                  Remove
                </button>
              )}
            </div>
            <span className="font-body text-label-sm text-on-surface-variant">
              {photo
                ? `Compressed ${formatBytes(photo.image.originalBytes)} → ${formatBytes(photo.image.blob.size)} (${photo.image.width}×${photo.image.height})`
                : 'JPG, PNG or WebP. Large photos are compressed automatically.'}
            </span>
            <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" className="hidden" onChange={pick} />
          </div>
        </div>

        <Field label="Full name">
          <input className="field" value={fullName} onChange={(e) => setFullName(e.target.value)} required maxLength={120} autoComplete="name" />
        </Field>
        <Field label="Job title" hint={`Shown under your name. Role: ${ROLE_LABEL[profile.role]}`}>
          <input className="field" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} maxLength={120} placeholder="e.g. Backend Developer" />
        </Field>

        <label className="flex cursor-pointer items-start gap-gutter-md rounded-sm border border-outline-variant p-gutter-md">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--color-primary)]" checked={emailOn} onChange={(e) => setEmailOn(e.target.checked)} />
          <span className="flex flex-col">
            <span className="font-body text-title-md text-on-surface">Email notifications</span>
            <span className="font-body text-body-md text-on-surface-variant">
              Assignments, reviews, blockers and due-date reminders, sent to {profile.email}.
            </span>
          </span>
        </label>

        <FormError message={error} />
        <ModalFooter>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || compressing}>
            {busy ? <Spinner /> : <Icon name="save" size={18} />}
            Save profile
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
