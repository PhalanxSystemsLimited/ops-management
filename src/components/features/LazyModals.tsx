import { lazy, Suspense, useEffect, useState, type ComponentProps, type ComponentType } from 'react';

/**
 * Code-split modals. Each modal lives in its own JS chunk that is:
 *  - kept off the critical path (not parsed during hydration),
 *  - preloaded when the browser is idle, so opening still feels instant,
 *  - mounted on first open and then kept mounted (close animations/state behave as before).
 */
function lazyModal<C extends ComponentType<any>>(load: () => Promise<C>, isOpen: (props: ComponentProps<C>) => boolean) {
  let promise: Promise<{ default: C }> | null = null;
  const preload = () => (promise ??= load().then((c) => ({ default: c })));
  const Lazy = lazy(preload);

  function LazyModal(props: ComponentProps<C>) {
    const open = isOpen(props);
    const [mounted, setMounted] = useState(open);
    if (open && !mounted) setMounted(true);

    useEffect(() => {
      const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500));
      idle(() => void preload());
    }, []);

    if (!mounted) return null;
    return (
      <Suspense fallback={null}>
        <Lazy {...props} />
      </Suspense>
    );
  }
  return LazyModal;
}

const taskModals = () => import('./TaskModals');

export const CreateTaskModal = lazyModal(() => taskModals().then((m) => m.CreateTaskModal), (p) => p.open);
export const ReviewModal = lazyModal(() => taskModals().then((m) => m.ReviewModal), (p) => p.task !== null);
export const SubmitWorkModal = lazyModal(() => taskModals().then((m) => m.SubmitWorkModal), (p) => p.task !== null);
export const BlockerModal = lazyModal(() => taskModals().then((m) => m.BlockerModal), (p) => p.task !== null);
export const InviteModal = lazyModal(() => import('./InviteModal').then((m) => m.InviteModal), (p) => p.open);
export const InviteLinkModal = lazyModal(() => import('./InviteModal').then((m) => m.InviteLinkModal), (p) => p.open);
