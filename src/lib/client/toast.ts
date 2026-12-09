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
  window.dispatchEvent(new CustomEvent<ToastDetail>(TOAST_EVENT, { detail: { message, kind, icon } }));
}
