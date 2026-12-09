export type ConfirmTone = 'danger' | 'warning' | 'primary';

export interface ConfirmOptions {
  title: string;
  message?: string;
  /** Consequences, shown as a list. */
  points?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
  /** Material Symbols icon name; defaults by tone. */
  icon?: string;
}

export interface ConfirmRequest extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

export const CONFIRM_EVENT = 'app:confirm';

let hostReady = false;

/**
 * Themed replacement for window.confirm, rendered by the global <ConfirmHost />.
 * Resolves true when the user confirms, false on cancel / Esc / backdrop click.
 */
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (!hostReady) {
    // Host not hydrated yet (very early click): fall back to the native dialog.
    const text = [options.title, options.message, ...(options.points ?? []).map((p) => `• ${p}`)].filter(Boolean).join('\n\n');
    return Promise.resolve(window.confirm(text));
  }
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent<ConfirmRequest>(CONFIRM_EVENT, { detail: { ...options, resolve } }));
  });
}

export function setConfirmHostReady(ready: boolean) {
  hostReady = ready;
}
