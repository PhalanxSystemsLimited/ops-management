import { useEffect, useRef, useState } from 'react';
import { CONFIRM_EVENT, setConfirmHostReady, type ConfirmRequest, type ConfirmTone } from '../../lib/client/confirm';
import { Icon } from './Icon';

const TONE: Record<ConfirmTone, { icon: string; badge: string; button: string }> = {
  danger: { icon: 'warning', badge: 'bg-error-container text-error', button: 'bg-error text-on-error hover:opacity-90' },
  warning: { icon: 'report', badge: 'bg-warning-container text-on-warning-container', button: 'btn-primary' },
  primary: { icon: 'help', badge: 'bg-primary-container text-on-primary-container', button: 'btn-primary' },
};

/** Global confirmation dialog; open it from any island with confirmDialog(). */
export default function ConfirmHost() {
  const ref = useRef<HTMLDialogElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const [req, setReq] = useState<ConfirmRequest | null>(null);
  const current = useRef<ConfirmRequest | null>(null);
  current.current = req;

  useEffect(() => {
    const onRequest = (e: Event) => {
      // A new request supersedes an unanswered one.
      current.current?.resolve(false);
      setReq((e as CustomEvent<ConfirmRequest>).detail);
    };
    window.addEventListener(CONFIRM_EVENT, onRequest);
    setConfirmHostReady(true);
    return () => {
      setConfirmHostReady(false);
      window.removeEventListener(CONFIRM_EVENT, onRequest);
    };
  }, []);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (req && !dialog.open) {
      dialog.showModal();
      // Destructive actions focus Cancel so Enter never deletes by accident.
      if (req.tone !== 'danger') confirmRef.current?.focus();
    }
    if (!req && dialog.open) dialog.close();
  }, [req]);

  const answer = (ok: boolean) => {
    req?.resolve(ok);
    setReq(null);
  };

  const tone = TONE[req?.tone ?? 'primary'];

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        answer(false);
      }}
      onClick={(e) => {
        if (e.target === ref.current) answer(false);
      }}
      aria-labelledby="confirm-title"
      aria-describedby="confirm-body"
      className="m-auto w-[calc(100%-24px)] max-w-md rounded-lg border border-outline-variant bg-surface-container-lowest p-0 text-on-surface shadow-xl open:animate-modal-enter"
    >
      {req && (
        <div className="flex flex-col gap-gutter-lg p-gutter-lg md:p-gutter-xl">
          <div className="flex items-start gap-gutter-md">
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${tone.badge}`}>
              <Icon name={req.icon ?? tone.icon} filled size={22} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="confirm-title" className="text-balance font-headline text-title-lg text-on-surface">
                {req.title}
              </h2>
              <div id="confirm-body" className="mt-gutter-xs flex flex-col gap-gutter-sm font-body text-body-md text-on-surface-variant">
                {req.message && <p className="break-words">{req.message}</p>}
                {req.points && req.points.length > 0 && (
                  <ul className="flex flex-col gap-gutter-xs">
                    {req.points.map((p) => (
                      <li key={p} className="flex gap-gutter-sm">
                        <Icon name="chevron_right" size={18} className="mt-0.5 shrink-0 text-outline" />
                        <span>{p}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
          <footer className="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
            <button type="button" onClick={() => answer(false)} className="btn btn-outline">
              {req.cancelLabel ?? 'Cancel'}
            </button>
            <button ref={confirmRef} type="button" onClick={() => answer(true)} className={`btn ${tone.button}`}>
              {req.confirmLabel ?? 'Confirm'}
            </button>
          </footer>
        </div>
      )}
    </dialog>
  );
}
