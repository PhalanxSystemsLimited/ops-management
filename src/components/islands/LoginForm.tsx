import { useState, type SubmitEvent } from 'react';
import { api, errorMessage } from '../../lib/client/api';
import { Field, FormError, Spinner } from '../ui/Field';
import { Icon } from '../ui/Icon';

const QUERY_ERRORS: Record<string, string> = {
  deactivated: 'This account has been deactivated. Contact your administrator.',
  expired: 'Your session expired. Please sign in again.',
};

export default function LoginForm({ next, queryError }: { next: string | null; queryError: string | null }) {
  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(queryError ? (QUERY_ERRORS[queryError] ?? null) : null);
  const [success, setSuccess] = useState<string | null>(null);

  const login = async (e: SubmitEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const qs = next ? `?next=${encodeURIComponent(next)}` : '';
      const { redirect } = await api<{ redirect: string }>(`/api/auth/login${qs}`, { body: { email, password } });
      setSuccess('Credentials verified. Redirecting to your workspace…');
      window.location.assign(redirect);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const forgot = async (e: SubmitEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/api/auth/forgot', { body: { email } });
      setSuccess('If that email belongs to an active account, a reset link is on its way.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="card flex flex-col gap-gutter-xl p-gutter-xl md:p-section">
      <header className="flex flex-col gap-gutter-xs">
        <h1 className="text-balance font-headline text-headline-lg text-on-surface">
          {mode === 'login' ? 'Sign in to your workspace' : 'Reset your password'}
        </h1>
        <p className="text-pretty font-body text-body-md text-on-surface-variant">
          {mode === 'login'
            ? 'Access is restricted to accounts provisioned by an administrator.'
            : "Enter your work email and we'll send you a secure link to set a new password."}
        </p>
      </header>

      <form onSubmit={mode === 'login' ? login : forgot} className="flex flex-col gap-gutter-lg">
        <Field label="Work email">
          <div className="relative flex items-center">
            <Icon name="mail" className="pointer-events-none absolute left-3 text-on-surface-variant" />
            <input
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="field min-h-[44px] pl-9"
            />
          </div>
        </Field>

        {mode === 'login' && (
          <label className="flex flex-col gap-gutter-xs">
            <span className="flex items-center justify-between">
              <span className="field-label">Password</span>
              <button
                type="button"
                onClick={() => {
                  setMode('forgot');
                  setError(null);
                  setSuccess(null);
                }}
                className="font-body text-label-sm text-primary hover:underline"
              >
                Forgot password?
              </button>
            </span>
            <div className="relative flex items-center">
              <Icon name="key" className="pointer-events-none absolute left-3 text-on-surface-variant" />
              <input
                type={show ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="field min-h-[44px] pl-9 pr-10"
              />
              <button
                type="button"
                onClick={() => setShow((v) => !v)}
                aria-label={show ? 'Hide password' : 'Show password'}
                className="absolute right-2 rounded-sm p-1 text-on-surface-variant hover:text-on-surface"
              >
                <Icon name={show ? 'visibility_off' : 'visibility'} />
              </button>
            </div>
          </label>
        )}

        <FormError message={error} />
        {success && (
          <div role="status" className="flex items-center gap-gutter-sm rounded-sm bg-success-container px-gutter-md py-gutter-sm font-body text-label-md text-on-success-container animate-fade-in">
            <Icon name="check_circle" />
            <span>{success}</span>
          </div>
        )}

        <button type="submit" disabled={busy} className="btn btn-primary min-h-[44px] w-full">
          {busy ? <Spinner /> : null}
          {mode === 'login' ? 'Sign In to Workspace' : 'Send Reset Link'}
          {!busy && <Icon name="arrow_forward" />}
        </button>

        {mode === 'forgot' && (
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
              setSuccess(null);
            }}
            className="font-body text-label-md text-on-surface-variant hover:text-on-surface"
          >
            ← Back to sign in
          </button>
        )}
      </form>

      <footer className="flex flex-col gap-gutter-xs border-t border-outline-variant pt-gutter-lg sm:flex-row sm:items-center sm:justify-between">
        <span className="font-body text-body-md text-on-surface-variant">Need an invite?</span>
        <span className="font-mono text-mono-sm text-on-surface-variant">Contact your workspace administrator</span>
      </footer>
    </article>
  );
}
