export type ToastKind = 'success' | 'error' | 'info' | 'badge';

export interface ToastDetail {
  message: string;
  kind: ToastKind;
  icon?: string;
}

export const TOAST_EVENT = 'app:toast';

/** Fire a toast from any island; rendered by the global <Toaster />. */
export function toast(message: string, kind: ToastKind = 'success', icon?: string) {
  if (typeof window === 'undefined') return;
  const detail: ToastDetail = { message, kind, icon };
  // The Toaster hydrates on idle; queue toasts fired before it is listening.
  if (!toasterReady) pending.push(detail);
  else window.dispatchEvent(new CustomEvent<ToastDetail>(TOAST_EVENT, { detail }));
}

let toasterReady = false;
const pending: ToastDetail[] = [];

/** Called by <Toaster /> once its listener is attached; returns queued toasts. */
export function attachToaster(): ToastDetail[] {
  toasterReady = true;
  return pending.splice(0);
}

export function detachToaster() {
  toasterReady = false;
}
