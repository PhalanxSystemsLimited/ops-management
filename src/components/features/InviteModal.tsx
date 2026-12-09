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

  useEffect(() => {
    if (open) {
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
      const { profile } = await api<{ profile: Profile }>('/api/admin/invite', {
        body: { full_name: fullName, email, job_title: jobTitle, role },
      });
      toast(`Invite sent to ${profile.email}`);
      onInvited?.(profile);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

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
