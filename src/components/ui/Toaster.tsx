import { useEffect, useState } from 'react';
import { attachToaster, detachToaster, TOAST_EVENT, type ToastDetail } from '../../lib/client/toast';
import { Icon } from './Icon';

interface Item extends ToastDetail {
  id: number;
}

const STYLE: Record<ToastDetail['kind'], { cls: string; icon: string }> = {
  success: { cls: 'bg-inverse-surface text-inverse-on-surface', icon: 'check_circle' },
  error: { cls: 'bg-error text-on-error', icon: 'error' },
  info: { cls: 'bg-inverse-surface text-inverse-on-surface', icon: 'info' },
  badge: { cls: 'bg-primary text-on-primary', icon: 'military_tech' },
};

/** Global toast stack (bottom-right on desktop, above the bottom nav on mobile). */
export default function Toaster() {
  const [items, setItems] = useState<Item[]>([]);

  useEffect(() => {
    let seq = 0;
    const onToast = (e: Event) => {
      const detail = (e as CustomEvent<ToastDetail>).detail;
      const id = ++seq;
      setItems((prev) => [...prev.slice(-3), { ...detail, id }]);
      setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), detail.kind === 'badge' ? 6000 : 4000);
    };
    window.addEventListener(TOAST_EVENT, onToast);
    for (const detail of attachToaster()) onToast(new CustomEvent(TOAST_EVENT, { detail }));
    return () => {
      detachToaster();
      window.removeEventListener(TOAST_EVENT, onToast);
    };
  }, []);

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-gutter-sm px-gutter-md lg:bottom-gutter-xl lg:items-end lg:px-gutter-xl">
      {items.map((t) => {
        const style = STYLE[t.kind];
        return (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex max-w-sm items-center gap-gutter-sm rounded-md px-gutter-lg py-gutter-md font-body text-label-lg shadow-lg animate-toast-in ${style.cls}`}
          >
            <Icon name={t.icon ?? style.icon} filled size={20} className={t.kind === 'badge' ? 'animate-badge-unlock rounded-full' : ''} />
            <span>{t.message}</span>
          </div>
        );
      })}
    </div>
  );
}
