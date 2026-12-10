import { useEffect, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { api, errorMessage } from '../../lib/client/api';
import { toast } from '../../lib/client/toast';
import type { Profile } from '../../lib/types';
import { Spinner } from '../ui/Field';
import { Icon } from '../ui/Icon';
import type { InviteLink } from './InviteModal';
import { InviteLinkModal } from './LazyModals';

/** How long an invite stays pending before "Invite again" is offered. */
export const REINVITE_AFTER_MS = 3 * 60 * 60 * 1000;

function pendingSince(p: Profile) {
  return Date.parse(p.invited_at ?? p.created_at);
}

/** True once `p` is still invited and the last invite went out at least REINVITE_AFTER_MS ago. Re-checks every minute. */
function useCanReinvite(p: Profile) {
  const due = p.status === 'invited' ? pendingSince(p) + REINVITE_AFTER_MS : null;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setNow(Date.now());
    if (due === null || Date.now() >= due) return;
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, [due]);

  return due !== null && now >= due;
}

/**
 * Re-sends the invite email for someone whose invite has been pending for a while.
 * If the email can't be sent, shows a one-time invite link to share instead.
 * Safe to place inside a link card: the click doesn't open the card.
 */
export function ReinviteButton({ person, onDone, className = '' }: { person: Profile; onDone?: () => void; className?: string }) {
  const visible = useCanReinvite(person);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<InviteLink | null>(null);

  const resend = async (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    try {
      const res = await api<{
        profile: Profile;
        inviteLink: string | null;
        emailError: string | null;
      }>('/api/admin/invite', {
        body: {
          full_name: person.full_name || person.email.split('@')[0],
          email: person.email,
          job_title: person.job_title ?? '',
          role: person.role,
        },
      });
      if (res.inviteLink) {
        setLink({
          url: res.inviteLink,
          email: res.profile.email,
          reason: res.emailError,
        });
        toast(`Couldn't email ${res.profile.email} — share the link instead`, 'info');
      } else {
        toast(`Invite sent again to ${res.profile.email}`);
      }
      onDone?.();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {visible && (
        <button type="button" onClick={(e) => void resend(e)} disabled={busy} className={`btn btn-outline btn-sm ${className}`}>
          {busy ? <Spinner /> : <Icon name="forward_to_inbox" size={16} />}
          Invite again
        </button>
      )}
      {/* Portal: the native <dialog> must not sit inside a link card, or clicks in it would open the card. */}
      {link && createPortal(<InviteLinkModal open onClose={() => setLink(null)} link={link} />, document.body)}
    </>
  );
}
