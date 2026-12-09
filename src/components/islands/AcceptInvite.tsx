import type { EmailOtpType } from '@supabase/supabase-js';
import { useEffect, useMemo, useState, type SubmitEvent } from 'react';
import { api, errorMessage } from '../../lib/client/api';
import { ROLE_LABEL } from '../../lib/format';
import { getBrowserSupabase } from '../../lib/supabase/browser';
import type { Profile } from '../../lib/types';
import { PASSWORD_RULES } from '../../lib/password-rules';
import { Avatar } from '../ui/Avatar';
import { FormError, Spinner } from '../ui/Field';
import { Icon } from '../ui/Icon';

type Phase = 'verifying' | 'ready' | 'invalid' | 'done';

const OTP_TYPES: EmailOtpType[] = ['invite', 'recovery', 'magiclink', 'signup', 'email'];

/**
 * Consumes the invite / recovery link (token_hash query, or #access_token hash),
 * then lets the user set a password and activates their profile.
 */
export default function AcceptInvite({ initialProfile, mode }: { initialProfile: Profile | null; mode: 'invite' | 'reset' }) {
  const [phase, setPhase] = useState<Phase>(initialProfile ? 'ready' : 'verifying');
  const [profile, setProfile] = useState<Profile | null>(initialProfile);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [fullName, setFullName] = useState(initialProfile?.full_name ?? '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isReset = mode === 'reset' || profile?.status === 'active';

  useEffect(() => {
    const supabase = getBrowserSupabase();
    const url = new URL(window.location.href);
    const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
    const tokenHash = url.searchParams.get('token_hash');
    const hasLinkPayload = Boolean(tokenHash || hash.get('access_token') || hash.get('error_description') || url.searchParams.get('error_description'));
    // Already signed in as the invited user and no fresh link to consume.
    if (initialProfile && !hasLinkPayload) return;
    setPhase('verifying');
    const typeParam = url.searchParams.get('type') ?? hash.get('type') ?? 'invite';
    const type = (OTP_TYPES.includes(typeParam as EmailOtpType) ? typeParam : 'invite') as EmailOtpType;

    const cleanUrl = () => {
      const keep = new URL(window.location.pathname, window.location.origin);
      if (mode === 'reset' || type === 'recovery') keep.searchParams.set('mode', 'reset');
      window.history.replaceState(null, '', keep.toString());
    };

    const loadProfile = async () => {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error('This link is invalid or has expired.');
      const { data } = await supabase.from('profiles').select('*').eq('id', userData.user.id).maybeSingle();
      if (!data) throw new Error('No workspace profile is linked to this account.');
      if (data.status === 'deactivated') throw new Error('This account has been deactivated.');
      setProfile(data);
      setFullName(data.full_name);
      setPhase('ready');
    };

    const run = async () => {
      const hashError = hash.get('error_description') ?? url.searchParams.get('error_description');
      if (hashError) throw new Error(hashError.replace(/\+/g, ' '));

      if (tokenHash || hash.get('access_token')) {
        // A fresh link always wins over any session already in this browser.
        await supabase.auth.signOut({ scope: 'local' });
      }
      if (tokenHash) {
        const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
        if (error) throw new Error(error.message);
      } else if (hash.get('access_token') && hash.get('refresh_token')) {
        const { error } = await supabase.auth.setSession({
          access_token: hash.get('access_token')!,
          refresh_token: hash.get('refresh_token')!,
        });
        if (error) throw new Error(error.message);
      }
      cleanUrl();
      await loadProfile();
    };

    run().catch((err: unknown) => {
      cleanUrl();
      setLinkError(errorMessage(err));
      setPhase('invalid');
    });
  }, [initialProfile, mode]);

  const results = useMemo(() => PASSWORD_RULES.map((r) => ({ ...r, ok: r.test(password) })), [password]);
  const score = results.filter((r) => r.ok).length;
  const strength = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'][score] ?? 'Too weak';
  const mismatch = confirm.length > 0 && confirm !== password;

  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    if (score < PASSWORD_RULES.length || mismatch) return;
    setBusy(true);
    setError(null);
    try {
      const { redirect } = await api<{ redirect: string }>('/api/auth/activate', {
        body: { password, full_name: fullName.trim() || undefined },
      });
      setPhase('done');
      setTimeout(() => window.location.assign(redirect), 700);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  if (phase === 'verifying') {
    return (
      <article className="card flex flex-col items-center gap-gutter-md p-section text-center">
        <Spinner className="h-6 w-6 text-primary" />
        <p className="font-body text-body-md text-on-surface-variant">Verifying your secure link…</p>
      </article>
    );
  }

  if (phase === 'invalid') {
    return (
      <article className="card flex flex-col gap-gutter-lg p-gutter-xl md:p-section">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-error-container text-on-error-container">
          <Icon name="link_off" size={24} />
        </span>
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-lg text-on-surface">Link unavailable</h1>
          <p className="font-body text-body-md text-on-surface-variant">
            {linkError ?? 'Open the invitation link from your email to continue.'} Invite links are single-use and expire — ask your administrator to send a new one.
          </p>
        </div>
        <a href="/login" className="btn btn-outline min-h-[44px]">
          Back to Sign In
        </a>
      </article>
    );
  }

  return (
    <article className="card flex flex-col gap-gutter-xl p-gutter-xl md:p-section">
      <header className="flex flex-col gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="text-balance font-headline text-headline-lg text-on-surface">{isReset ? 'Set a new password' : 'Set up your account password'}</h1>
          <p className="font-body text-body-md text-on-surface-variant">
            {isReset ? 'Choose a strong password you have not used before.' : 'Complete onboarding to unlock your workspace and assigned tasks.'}
          </p>
        </div>
        {profile && (
          <div className="flex items-center justify-between gap-gutter-md rounded-md border border-outline-variant bg-surface-container-low p-gutter-md">
            <div className="flex min-w-0 items-center gap-gutter-md">
              <Avatar name={profile.full_name} src={profile.avatar_url} />
              <div className="min-w-0">
                <p className="truncate font-body text-title-md text-on-surface">{profile.full_name}</p>
                <p className="truncate font-mono text-mono-sm text-on-surface-variant">{profile.email}</p>
              </div>
            </div>
            <span className="shrink-0 rounded-full bg-primary-container px-gutter-md py-gutter-xs font-body text-label-sm text-on-primary-container">{ROLE_LABEL[profile.role]}</span>
          </div>
        )}
      </header>

      <form onSubmit={submit} className="flex flex-col gap-gutter-lg">
        {!isReset && (
          <label className="flex flex-col gap-gutter-xs">
            <span className="field-label">Display name</span>
            <input className="field min-h-[44px]" required maxLength={120} value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </label>
        )}

        <label className="flex flex-col gap-gutter-xs">
          <span className="field-label">{isReset ? 'New password' : 'Create password'}</span>
          <div className="relative flex items-center">
            <Icon name="key" className="pointer-events-none absolute left-3 text-on-surface-variant" />
            <input
              type={show ? 'text' : 'password'}
              required
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="field min-h-[44px] pl-9 pr-10"
            />
            <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute right-2 p-1 text-on-surface-variant">
              <Icon name={show ? 'visibility_off' : 'visibility'} />
            </button>
          </div>
        </label>

        <div className="flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between font-body text-label-md">
            <span className="text-on-surface-variant">Password strength</span>
            <span className={`font-mono text-mono-sm ${score === 4 ? 'text-success' : 'text-on-surface-variant'}`}>
              {strength} ({score}/4)
            </span>
          </div>
          <div className="grid grid-cols-4 gap-gutter-xs" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={`h-1.5 rounded-full transition-colors duration-300 ${i < score ? (score === 4 ? 'bg-success' : score >= 2 ? 'bg-warning' : 'bg-error') : 'bg-surface-container-high'}`} />
            ))}
          </div>
          <ul className="grid grid-cols-2 gap-gutter-xs">
            {results.map((r) => (
              <li key={r.id} className={`flex items-center gap-gutter-xs font-body text-label-sm transition-colors ${r.ok ? 'text-success' : 'text-on-surface-variant'}`}>
                <Icon name={r.ok ? 'check_circle' : 'radio_button_unchecked'} size={16} filled={r.ok} />
                {r.label}
              </li>
            ))}
          </ul>
        </div>

        <label className="flex flex-col gap-gutter-xs">
          <span className="field-label">Confirm password</span>
          <input
            type={show ? 'text' : 'password'}
            required
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className={`field min-h-[44px] ${mismatch ? 'border-error focus:border-error focus:ring-error' : ''}`}
          />
          {mismatch && <span className="font-body text-label-sm text-error">Passwords do not match</span>}
        </label>

        <FormError message={error} />
        {phase === 'done' && (
          <div role="status" className="flex items-center gap-gutter-sm rounded-sm bg-success-container px-gutter-md py-gutter-sm font-body text-label-md text-on-success-container animate-fade-in">
            <Icon name="check_circle" />
            {isReset ? 'Password updated. Redirecting…' : 'Account activated. Entering your workspace…'}
          </div>
        )}

        <button type="submit" disabled={busy || score < 4 || mismatch || !confirm} className="btn btn-primary min-h-[44px] w-full">
          {busy ? <Spinner /> : <Icon name="verified_user" />}
          {isReset ? 'Update Password & Sign In' : 'Activate Account & Sign In'}
        </button>
      </form>

      <footer className="flex items-center justify-between border-t border-outline-variant pt-gutter-lg font-mono text-mono-sm text-on-surface-variant">
        <span>SECURE ONBOARDING</span>
        <a href="/login" className="hover:text-on-surface">
          Back to Sign In
        </a>
      </footer>
    </article>
  );
}
