import { useEffect, useState, type SubmitEvent } from 'react';
import { api, errorMessage } from '../../lib/client/api';
import { toast } from '../../lib/client/toast';
import type { Profile } from '../../lib/types';
import { Field, FormError, Spinner } from '../ui/Field';
import { Icon } from '../ui/Icon';
import { Modal, ModalFooter } from '../ui/Modal';

/** Invite a teammate by email (public sign-up is disabled). */
export function InviteModal({
  open,
  onClose,
  onInvited,
  allowSuperAdmin = false,
}: {
  open: boolean;
  onClose: () => void;
  onInvited?: (p: Profile) => void;
  /** Only super admins may invite another super admin. */
  allowSuperAdmin?: boolean;
}) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [role, setRole] = useState<'dev' | 'admin' | 'super_admin'>('dev');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<InviteLink | null>(null);

  useEffect(() => {
    if (open) {
      setLink(null);
      setFullName('');
      setEmail('');
      setJobTitle('');
      setRole('dev');
      setError(null);
    }
  }, [open]);

  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ profile: Profile; emailSent: boolean; inviteLink: string | null; emailError: string | null }>('/api/admin/invite', {
        body: { full_name: fullName, email, job_title: jobTitle, role },
      });
      onInvited?.(res.profile);
      if (res.inviteLink) {
        setLink({ url: res.inviteLink, email: res.profile.email, reason: res.emailError });
        toast(`Invite created for ${res.profile.email} — share the link`, 'info');
      } else {
        toast(`Invite sent to ${res.profile.email}`);
        onClose();
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (link) return <InviteLinkModal open={open} onClose={onClose} link={link} />;

  return (
    <Modal open={open} onClose={onClose} title="Invite Teammate" subtitle="They'll receive an email to set their password">
      <form onSubmit={submit} className="flex flex-col gap-gutter-lg p-gutter-lg md:p-gutter-xl">
        <Field label="Full name">
          <input className="field" required maxLength={120} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Priya Nair" />
        </Field>
        <Field label="Work email">
          <input className="field" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" />
        </Field>
        <div className="grid grid-cols-1 gap-gutter-lg sm:grid-cols-2">
          <Field label="Job title / department">
            <input className="field" maxLength={120} value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} placeholder="Security & Auth" />
          </Field>
          <Field label="Role">
            <select className="field" value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
              <option value="dev">Developer</option>
              <option value="admin">Admin</option>
              {allowSuperAdmin && <option value="super_admin">Super Admin</option>}
            </select>
          </Field>
        </div>
        <FormError message={error} />
        <ModalFooter>
          <button type="button" onClick={onClose} className="btn btn-outline">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="btn btn-primary">
            {busy ? <Spinner /> : <Icon name="forward_to_inbox" />}
            Send Invite
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

export interface InviteLink {
  url: string;
  email: string;
  /** Why the email couldn't be sent, if that's why we're showing a link. */
  reason: string | null;
}

/** Shows a one-time invite link to copy, used when the invite email couldn't be sent. */
export function InviteLinkModal({ open, onClose, link }: { open: boolean; onClose: () => void; link: InviteLink }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) setCopied(false);
  }, [open]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast('Copy failed — select the link and copy it manually', 'error');
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Share Invite Link" subtitle={link.email}>
      <div className="flex flex-col gap-gutter-lg p-gutter-lg md:p-gutter-xl">
        {link.reason ? (
          <p className="flex items-start gap-gutter-sm rounded-sm bg-warning-container px-gutter-md py-gutter-sm font-body text-label-md text-on-warning-container">
            <Icon name="mail_lock" size={18} />
            <span>
              The invite email couldn't be sent, but the account is ready. Send this link to them privately.
              <span className="mt-1 block font-mono text-mono-sm opacity-80">Email error: {link.reason}</span>
            </span>
          </p>
        ) : (
          <p className="font-body text-body-md text-on-surface-variant">This person was already invited. Here is a fresh invite link to send them privately.</p>
        )}
        <div className="flex flex-col gap-gutter-xs">
          <span className="field-label">One-time invite link</span>
          <textarea readOnly rows={3} value={link.url} onFocus={(e) => e.currentTarget.select()} className="field break-all font-mono text-mono-sm" />
          <span className="font-body text-label-sm text-on-surface-variant">Works once and expires (24 hours by default). Anyone with the link can activate this account.</span>
        </div>
        <ModalFooter>
          <button type="button" onClick={onClose} className="btn btn-outline">
            Done
          </button>
          <button type="button" onClick={() => void copy()} className="btn btn-primary">
            <Icon name={copied ? 'check' : 'content_copy'} />
            {copied ? 'Copied' : 'Copy Link'}
          </button>
        </ModalFooter>
      </div>
    </Modal>
  );
}
